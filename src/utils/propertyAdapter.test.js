import assert from 'node:assert/strict';
import test from 'node:test';
import { adaptProperties, adaptProperty } from './propertyAdapter.js';

const agent = { role: 'broker', brokerProfile: { companyType: 'broker' } };
const admin = { role: 'admin', brokerProfile: { companyType: 'broker' } };
const developer = { role: 'broker', brokerProfile: { companyType: 'developer' } };

test('only official projects from the Aayan and Casa Corbett listings reach the builder cards', () => {
  const properties = adaptProperties([
    { title: 'Aayan Residency – Affordable', broker: agent, isDeveloperListing: true, builderName: 'Aayan Residency' },
    { title: 'Casa Corbett Farmhouse', broker: admin, isDeveloperListing: true },
    { title: 'Aayan Residency Plotted Development', broker: admin, isDeveloperListing: true }
  ]);
  assert.equal(properties.length, 3);
  assert.equal(properties[0].isDeveloperAccount, false);
  assert.equal(properties[0].builderName, '');
  assert.deepEqual(properties.filter(p => p.isDeveloperListing).map(p => p.title),
    ['Casa Corbett Farmhouse', 'Aayan Residency Plotted Development']);
});

test('builder flag requires a known eligible owner and an explicit project selection', () => {
  for (const broker of [agent, null, 'owner-id', { role: 'broker' }, { role: 'user' }]) {
    assert.equal(adaptProperty({ broker, isDeveloperListing: true }).isDeveloperListing, false);
  }
  for (const broker of [admin, developer, { role: 'developer' }]) {
    assert.equal(adaptProperty({ broker, isDeveloperListing: true }).isDeveloperListing, true);
    assert.equal(adaptProperty({ broker, isDeveloperListing: false }).isDeveloperListing, false);
  }
});
