'use strict';

function downloadCapstoneCsv(filename, headers, rows) {
  const lines = [headers, ...rows].map(row =>
    row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')
  );
  const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
