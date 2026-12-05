(() => {
  function orderGamePickerRows(rows, order) {
    const byId = new Map(rows.map(row => [row.id, row]));
    const sorted = [];
    for (const id of order) {
      if (!byId.has(id)) continue;
      sorted.push(byId.get(id));
      byId.delete(id);
    }
    return sorted.concat([...byId.values()]);
  }
  if (typeof window !== 'undefined') window.orderGamePickerRows = orderGamePickerRows;
  if (typeof module !== 'undefined') module.exports = orderGamePickerRows;
})();
