export function diffOrderUpdates(previousSnapshot, nextOrders) {
  const snapshot = new Map();
  const updates = [];
  for (const order of Array.isArray(nextOrders) ? nextOrders : []) {
    if (!order || typeof order.id !== 'string') continue;
    snapshot.set(order.id, order.status);
    if (!previousSnapshot?.has(order.id)) {
      updates.push({ type: 'new', order });
    } else if (previousSnapshot.get(order.id) !== order.status) {
      updates.push({ type: 'status', order, previousStatus: previousSnapshot.get(order.id) });
    }
  }
  return { updates, snapshot };
}
