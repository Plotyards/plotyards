"use client";

import { useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { readLeadFile } from '../utils/leadFile';

const pageSize = 10;
const label = user => [user?.name, user?.brokerProfile?.companyName, user?.phone || user?.email].filter(Boolean).join(' · ');

export default function LeadImport({ users }) {
  const [brokerId, setBrokerId] = useState('');
  const [filename, setFilename] = useState('');
  const [rows, setRows] = useState([]);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('All');
  const realtors = users.filter(u => u.role === 'broker' && u.isActive && u.brokerStatus === 'approved' &&
    u.brokerProfile?.companyType !== 'developer').sort((a, b) => label(a).localeCompare(label(b)));
  const realtor = realtors.find(u => u._id === brokerId);

  const reset = () => {
    setReport(null);
    setFilename('');
    setRows([]);
    setError('');
    setPage(0);
    setFilter('All');
  };

  const preview = async file => {
    if (!file) return;
    reset();
    setFilename(file.name);
    setBusy('Reading file and checking for duplicates…');
    try {
      const parsed = await readLeadFile(file);
      setBusy('Checking ' + parsed.length + ' rows against the realtor’s CRM…');
      const data = await apiRequest('/admin/leads/import', {
        method: 'POST', body: { brokerId, rows: parsed, commit: false }
      });
      setRows(parsed);
      setReport(data);
    } catch (err) {
      setError(err.message || 'Could not read this file. Try an Excel sheet or a text PDF.');
    } finally {
      setBusy('');
    }
  };

  const assign = async () => {
    setError('');
    setBusy('Adding leads to the CRM…');
    try {
      const data = await apiRequest('/admin/leads/import', {
        method: 'POST', body: { brokerId, rows, commit: true }
      });
      setReport({ ...data, done: true });
      setFilter('All');
      setPage(0);
    } catch (err) {
      setError(err.message + ' You can safely retry. Existing contacts are skipped.');
    } finally {
      setBusy('');
    }
  };

  const reasons = new Map(report?.skipped.map(item => [item.index, item.reason]));
  const duplicates = report?.skipped.filter(item => item.reason === 'Duplicate').length || 0;
  const visible = rows.map((row, index) => ({ ...row, reason: reasons.get(index) }))
    .filter(row => filter === 'All' || (filter === 'Skipped' ? row.reason : !row.reason));
  const pageCount = Math.ceil(visible.length / pageSize);
  const control = 'rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-text">Import CRM leads</h2>
        <p className="mt-1 text-sm text-muted">Send a buyer list directly to one realtor’s Leads tab. These contacts stay off the Premium Leads feed.</p>
      </div>
      <label className="block text-sm font-bold">
        Assign to realtor
        <select className={control + ' mt-2 block w-full truncate'} value={brokerId} disabled={!!busy}
          onChange={e => { reset(); setBrokerId(e.target.value); }}>
          <option value="">{realtors.length ? 'Choose a realtor' : 'No active, approved realtors'}</option>
          {realtors.map(user => <option key={user._id} value={user._id}>{label(user)}</option>)}
        </select>
      </label>
      <label className={'flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center focus-within:ring-2 focus-within:ring-primary ' +
        (realtor && !busy ? 'cursor-pointer border-primary/30 bg-rose-50/40 hover:bg-rose-50' : 'border-gray-200 bg-gray-50')}>
        <FileSpreadsheet className="text-primary" size={28} />
        <span className="max-w-full break-all text-sm font-extrabold">{filename || 'Choose an Excel, CSV or PDF file'}</span>
        <span className="text-xs text-muted">XLSX, XLS, CSV or text PDF · Up to 10 MB and 5,000 rows</span>
        <span className="text-xs text-muted">Use Buyer Name and Contact Number headers. Email ID, Requirement and Message are optional.</span>
        <span className="text-xs text-muted">Use the first worksheet or a PDF with column headers on every page.</span>
        <input type="file" className="sr-only" disabled={!realtor || !!busy} accept=".xlsx,.xls,.csv,.pdf"
          onChange={e => { const file = e.target.files[0]; e.target.value = ''; preview(file); }} />
        {filename && !busy && <span className="text-xs font-bold text-primary">Choose another file</span>}
      </label>
      {busy && <p role="status" className="flex items-center gap-2 text-sm font-bold"><Loader2 className="animate-spin" size={16} />{busy}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-primary">{error}</p>}
      {report && (
        <>
          {report.done && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
            <CheckCircle2 className="shrink-0" size={20} /> {report.imported} leads added to {label(realtor)}. {rows.length - report.imported} skipped.
          </p>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Rows', rows.length], [report.done ? 'Imported' : 'Ready', report.done ? report.imported : report.ready],
              ['Duplicates', duplicates], ['Invalid', reasons.size - duplicates]
            ].map(([title, count]) => (
              <div key={title} className="rounded-xl border border-gray-200 p-3">
                <p className="text-xs font-bold text-muted">{title}</p>
                <p className="text-xl font-black">{count}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-extrabold">{report.done ? 'Import report' : 'Review leads'}</h3>
            <select aria-label="Filter preview" className={control} value={filter}
              onChange={e => { setFilter(e.target.value); setPage(0); }}>
              <option value="All">All rows</option>
              <option value="Skipped">Skipped rows</option>
              <option value="Valid">{report.done ? 'Imported rows' : 'Ready rows'}</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-muted"><tr>{['Source', 'Buyer name', 'Phone', 'Email', 'Result'].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-gray-100">
                {visible.slice(page * pageSize, (page + 1) * pageSize).map(row => (
                  <tr key={row.line}>
                    <td className="p-3 text-muted">{row.line}</td>
                    <td className="max-w-48 break-words p-3 font-bold">{row.name || '—'}</td>
                    <td className="p-3">{row.phone || '—'}</td>
                    <td className="max-w-56 break-all p-3">{row.email || '—'}</td>
                    <td className={'p-3 font-bold ' + (row.reason ? 'text-amber-800' : 'text-emerald-700')}>
                      {row.reason || (report.done ? 'Imported' : 'Ready')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && <p className="p-4 text-sm text-muted">No matching rows.</p>}
          </div>
          {pageCount > 1 && <div className="flex items-center justify-between text-xs font-bold">
            <button className={control} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
            Page {page + 1} of {pageCount}
            <button className={control} disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
          </div>}
          {!report.done && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-sm font-medium">Recipient <strong>{label(realtor)}</strong></p>
            <button disabled={!!busy || !report.ready || !realtor} onClick={assign}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-white disabled:opacity-50">
              <Upload size={16} /> Import {report.ready} leads
            </button>
          </div>}
        </>
      )}
    </div>
  );
}
