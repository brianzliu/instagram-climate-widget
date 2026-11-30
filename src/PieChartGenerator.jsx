import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Download, Plus, X } from 'lucide-react';
import { chartColors, drawPieChart } from './pie-chart.js';
import './pie-chart.css';

const exampleRows = [
  ['Always', '4'], ['Often', '7'], ['Sometimes', '4'], ['Rarely', '1'], ['Never', '0'],
].map(([label, value], id) => ({ id, label, value, color: chartColors[id] }));

function PieChartGenerator() {
  const [rows, setRows] = useState(exampleRows);
  const [fontReady, setFontReady] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const canvas = useRef(null);
  const nextId = useRef(exampleRows.length);

  const complete = rows.every(row => row.label.trim() && row.value.trim()
    && Number.isFinite(Number(row.value)) && Number(row.value) >= 0);
  const hasValues = rows.some(row => Number(row.value) > 0);
  const valid = complete && hasValues;

  useEffect(() => {
    document.fonts.load('600 26px "Chart Fredoka"').finally(() => setFontReady(true));
  }, []);

  useEffect(() => {
    if (fontReady && valid) {
      drawPieChart(canvas.current, rows.map(row => ({ ...row, label: row.label.trim() })));
    }
  }, [fontReady, valid, rows]);

  function updateRow(id, field, value) {
    setRows(current => current.map(row => row.id === id ? { ...row, [field]: value } : row));
  }

  function addRow() {
    const id = nextId.current++;
    const color = chartColors.find(candidate => !rows.some(row => row.color === candidate));
    setRows([...rows, { id, label: '', value: '0', color: color ?? chartColors[0] }]);
  }

  function download() {
    setExporting(true);
    setExportError('');
    canvas.current.toBlob(blob => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'pie-chart.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        setExportError('The PNG could not be created. Try downloading again.');
      }
      setExporting(false);
    }, 'image/png');
  }

  return <main className="chart-generator">
    <a className="chart-back" href="./index.html"><ArrowLeft size={17} /> Touch Grass</a>
    <header className="chart-header">
      <h1>Pie chart generator</h1>
      <button className="chart-download" type="button" disabled={!valid || !fontReady || exporting} onClick={download}>
        <Download size={18} /> Download PNG
      </button>
    </header>
    {exportError && <p role="alert">{exportError}</p>}
    <div className="chart-workspace">
      <section className="chart-editor" aria-labelledby="chart-data">
        <h2 id="chart-data">Chart data</h2>
        <p id="chart-hint">Edit the example labels and values. Use counts or percentages.</p>
        <div className="chart-row chart-row-head" aria-hidden="true">
          <span>Color</span><span>Label</span><span>Value</span>
        </div>
        {rows.map((row, index) => <div className="chart-row" key={row.id}>
          <input type="color" aria-label={`Color for row ${index + 1}`} value={row.color} onChange={event => updateRow(row.id, 'color', event.target.value)} />
          <input type="text" aria-label={`Label for row ${index + 1}`} maxLength={48} value={row.label} onChange={event => updateRow(row.id, 'label', event.target.value)} />
          <input type="number" aria-label={`Value for row ${index + 1}`} aria-describedby="chart-hint" min="0" step="any" value={row.value} onChange={event => updateRow(row.id, 'value', event.target.value)} />
          <button type="button" className="chart-remove" aria-label={`Remove row ${index + 1}`} disabled={rows.length === 1} onClick={() => setRows(rows.filter(item => item.id !== row.id))}><X size={17} /></button>
        </div>)}
        <button type="button" className="chart-add" disabled={rows.length >= chartColors.length} onClick={addRow}><Plus size={18} /> Add category</button>
      </section>
      <section className="chart-preview" aria-labelledby="chart-preview-heading">
        <h2 id="chart-preview-heading">Preview</h2>
        <div className="chart-paper">
          <canvas ref={canvas} hidden={!valid || !fontReady} role="img" aria-label="Pie chart with each category and its share in the legend" />
          {(!valid || !fontReady) && <p role="status">
            {!complete ? 'Enter a label and a nonnegative value for each category.'
              : !hasValues ? 'Enter at least one value greater than zero.' : 'Loading chart…'}
          </p>}
        </div>
      </section>
    </div>
  </main>;
}

createRoot(document.getElementById('root')).render(<PieChartGenerator />);
