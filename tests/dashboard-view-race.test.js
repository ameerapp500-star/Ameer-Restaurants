import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/lib/dashboard-ui.js', import.meta.url), 'utf8');

test('restaurant switching invalidates older role, menu and subscription responses', () => {
  const start = source.indexOf('async function selectRestaurant(id)');
  const end = source.indexOf('async function render()', start);
  const select = source.slice(start, end);
  assert.match(select, /const selectionGeneration = \+\+restaurantSelectionGeneration/);
  assert.match(select, /const isCurrentSelection = \(\) => selectionGeneration === restaurantSelectionGeneration/);
  assert.match(select, /if \(!isCurrentSelection\(\)\) return;/);
  assert.match(select, /loadSubscriptionStatus\(selectedRestaurant\.id\)/);
  assert.match(select, /loadSubscriptionNotifications\(selectedRestaurant\.id\)/);
});

test('staff and domain tab responses are ignored after changing tab or restaurant', () => {
  for (const [name, startText, endText] of [
    ['staff', 'async function openStaffTab', 'function bindStaffControls'],
    ['domain', 'async function openDomainTab', 'function bindDomainControls']
  ]) {
    const start = source.indexOf(startText);
    const end = source.indexOf(endText, start);
    const section = source.slice(start, end);
    assert.match(section, /viewGeneration !== editorViewGeneration/);
    assert.match(section, /activeRestaurant\?\.id !== restaurantId/);
    assert.match(section, new RegExp('data-tab="' + name + '"\\]\\.active'));
  }
});

test('menu and order tab responses are generation-checked before updating the editor', () => {
  const start = source.indexOf("root.querySelectorAll('[data-tab]').forEach");
  const end = source.indexOf("root.querySelector('#dashPublish')", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const viewGeneration = \+\+editorViewGeneration/);
  assert.match(handler, /const isCurrent = \(\) => viewGeneration === editorViewGeneration/);
  assert.match(handler, /const nextMenu = await listMenu[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?menu = nextMenu/);
  assert.match(handler, /const nextOrders = await listRestaurantOrders[\s\S]*?if \(!isCurrent\(\)\) return;[\s\S]*?orders = nextOrders/);
});

test('tab changes invalidate pending view loads before the next async request starts', () => {
  const start = source.indexOf("root.querySelectorAll('[data-tab]').forEach");
  const handler = source.slice(start, source.indexOf('bindProfile();', start));
  assert.match(handler, /const viewGeneration = \+\+editorViewGeneration/);
  assert.match(handler, /stopOrdersPolling\(\);[\s\S]*?stopOrderAlerts\(\);[\s\S]*?const viewGeneration/);
});
