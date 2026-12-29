// حفظ التقرير المعروض ملف PDF على الجهاز مباشرة، دون نافذة الطباعة ودون أي خدمة خارجية.
// تُرسم الصفحات على canvas كي يتولى المتصفح تشكيل الحروف العربية، ثم تُجمع في ملف PDF واحد.

const PAGE = { width: 595.28, height: 841.89, margin: 36 }; // A4 بوحدة النقطة
const SCALE = 3; // 216 نقطة لكل بوصة
const FAMILY = '"Plex Arabic", Tahoma, Arial, sans-serif';
const CELL = { size: 9.5, line: 14, padX: 6, padY: 4.5 };
const SHORT_TABLE = 260;
const inner = PAGE.width - PAGE.margin * 2;
const right = PAGE.width - PAGE.margin;
const bottom = PAGE.height - PAGE.margin - 14; // مساحة رقم الصفحة

// ---------------------------------------------------------------------------
// قراءة التقرير من الصفحة: بالترتيب نفسه الذي اختاره المستخدم
// ---------------------------------------------------------------------------

function cellText(cell) {
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('.sort-arrow').forEach(arrow => arrow.remove());
  return copy.textContent.trim();
}

// «اختصاص: العيون — 33 عملية»
const headingText = h2 => h2 ? [...h2.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(' — ') : '';

function readTable(table) {
  const rowOf = tr => [...tr.cells].map(cell => ({
    text: cellText(cell), span: cell.colSpan, total: cell.classList.contains('total'),
    centered: getComputedStyle(cell).textAlign === 'center'
  }));
  const headCells = [...table.tHead.rows[0].cells];
  const widths = headCells.map(cell => cell.getBoundingClientRect().width);
  const sum = widths.reduce((a, b) => a + b, 0);
  return {
    widths: widths.map(w => w / sum * inner),
    head: rowOf(table.tHead.rows[0]),
    body: [...table.tBodies[0].rows].map(rowOf),
    foot: rowOf(table.tFoot.rows[0])
  };
}

function readReport(view) {
  const container = view.querySelector('.report-container');
  return {
    title: view.querySelector('h1').textContent.trim(),
    audit: view.querySelector('.audit').textContent.trim(),
    invalid: view.querySelector('.audit').classList.contains('invalid'),
    sections: [...container.querySelectorAll('table')].map(table => ({
      heading: headingText(table.closest('.spec-section')?.querySelector('h2')),
      ...readTable(table)
    })),
    message: container.querySelector('table') ? '' : container.textContent.trim()
  };
}

// ---------------------------------------------------------------------------
// الرسم
// ---------------------------------------------------------------------------

class Pages {
  constructor(colors) {
    this.colors = colors;
    this.canvases = [];
    this.add();
  }

  add() {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE.width * SCALE);
    canvas.height = Math.round(PAGE.height * SCALE);
    this.canvases.push(canvas);
    this.ctx = canvas.getContext('2d');
    this.ctx.scale(SCALE, SCALE);
    this.ctx.direction = 'rtl';
    this.ctx.textBaseline = 'middle';
    this.box(0, 0, PAGE.width, PAGE.height, '#fff');
    this.y = PAGE.margin;
  }

  box(x, y, width, height, color) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, width, height);
  }

  font(size, bold) { this.ctx.font = `${bold ? 600 : 400} ${size}px ${FAMILY}`; }

  text(value, x, y, { size = CELL.size, bold = false, color = this.colors.ink, align = 'right' } = {}) {
    this.font(size, bold);
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align;
    this.ctx.fillText(value, x, y);
  }

  wrap(value, width, size, bold) {
    this.font(size, bold);
    const lines = [];
    for (const word of value.split(/\s+/)) {
      const longer = lines.length ? lines.at(-1) + ' ' + word : word;
      if (lines.length && this.ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  }

  // سطر واحد من الجدول مع حساب ارتفاعه حسب أطول خانة
  layoutRow(cells, widths, bold) {
    let column = 0;
    const laid = cells.map(cell => {
      const width = widths.slice(column, column += cell.span).reduce((a, b) => a + b, 0);
      return { ...cell, width, lines: this.wrap(cell.text, width - CELL.padX * 2, CELL.size, bold || cell.total) };
    });
    return { cells: laid, bold, height: Math.max(...laid.map(c => c.lines.length)) * CELL.line + CELL.padY * 2 };
  }

  drawRow(row, background, lastTotal) {
    const { colors } = this;
    let edge = right;
    for (const cell of row.cells) {
      const x = edge - cell.width, strong = lastTotal && cell.total;
      const fill = strong ? colors.accent : cell.total ? colors.tint : background;
      this.box(x, this.y, cell.width, row.height, fill);
      const top = this.y + (row.height - cell.lines.length * CELL.line) / 2 + CELL.line / 2;
      cell.lines.forEach((line, i) => this.text(line, cell.centered ? x + cell.width / 2 : edge - CELL.padX, top + i * CELL.line, {
        bold: row.bold || cell.total, align: cell.centered ? 'center' : 'right',
        color: strong ? '#fff' : row.bold || cell.total ? colors.deep : colors.ink
      }));
      edge = x;
    }
    this.y += row.height;
    this.box(PAGE.margin, this.y - 0.4, inner, 0.5, colors.border);
  }

  drawSection(section) {
    const { colors } = this;
    const head = this.layoutRow(section.head, section.widths, true);
    const body = section.body.map(cells => this.layoutRow(cells, section.widths, false));
    const foot = this.layoutRow(section.foot, section.widths, true);
    const headingHeight = section.heading ? 24 : 0;

    // لا يبقى عنوان وحده في آخر الصفحة، ولا سطر المجموع وحده في أولها
    const start = headingHeight + head.height + (body[0]?.height || 0) + (body.length === 1 ? foot.height : body[1]?.height || 0);
    const whole = headingHeight + head.height + foot.height + body.reduce((sum, row) => sum + row.height, 0);
    // الجدول القصير ينتقل كاملاً إلى الصفحة التالية بدل أن ينقسم
    if (this.y + (whole <= SHORT_TABLE ? whole : start) > bottom) this.add();
    if (section.heading) {
      this.text(section.heading, right, this.y + 11, { size: 12, bold: true });
      this.y += headingHeight;
    }
    this.drawRow(head, colors.head);
    body.forEach((row, i) => {
      const needed = row.height + (i === body.length - 1 ? foot.height : 0);
      if (this.y + needed > bottom) {
        this.add();
        this.drawRow(head, colors.head);
      }
      this.drawRow(row, i % 2 ? colors.stripe : '#fff');
    });
    this.drawRow(foot, colors.head, true);
    this.y += 20;
  }
}

function themeColors() {
  const style = getComputedStyle(document.documentElement);
  const read = name => style.getPropertyValue(name).trim();
  return {
    ink: read('--ink'), deep: read('--deep'), accent: read('--teal'), tint: read('--tint'),
    head: read('--tint-strong'), border: read('--border'), danger: read('--danger'),
    dangerTint: read('--danger-tint'), stripe: '#f9fbfb'
  };
}

function drawReport(report) {
  const colors = themeColors(), pages = new Pages(colors);
  pages.text(report.title, right, pages.y + 12, { size: 18, bold: true });
  pages.y += 34;
  if (report.audit) {
    const lines = pages.wrap(report.audit, inner - 20, 9.5, true), height = lines.length * 15 + 12;
    pages.box(PAGE.margin, pages.y, inner, height, report.invalid ? colors.dangerTint : colors.tint);
    lines.forEach((line, i) => pages.text(line, right - 10, pages.y + 13.5 + i * 15,
      { bold: true, color: report.invalid ? colors.danger : colors.deep }));
    pages.y += height + 14;
  }
  if (report.message) pages.text(report.message, right, pages.y + 12, { size: 11 });
  report.sections.forEach(section => pages.drawSection(section));

  const total = pages.canvases.length;
  if (total > 1) pages.canvases.forEach((canvas, i) => {
    pages.ctx = canvas.getContext('2d');
    pages.text(`صفحة ${i + 1} من ${total}`, PAGE.width / 2, PAGE.height - PAGE.margin + 4, { size: 8.5, align: 'center' });
  });
  return pages.canvases;
}

// ---------------------------------------------------------------------------
// ملف PDF: صورة واحدة لكل صفحة
// ---------------------------------------------------------------------------

async function toPdf(canvases) {
  const encoder = new TextEncoder(), parts = [], offsets = [];
  let length = 0;
  const write = data => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, ...content) => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
    content.forEach(write);
    write('\nendobj\n');
  };
  const pageId = i => 3 + i * 3;

  write('%PDF-1.4\n');
  write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${canvases.length} /Kids [${canvases.map((_, i) => pageId(i) + ' 0 R').join(' ')}] >>`);
  for (const [i, canvas] of canvases.entries()) {
    const id = pageId(i);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.93));
    if (!blob) throw new Error('لم يتمكن المتصفح من إنشاء الصفحة.');
    const image = new Uint8Array(await blob.arrayBuffer());
    const draw = `q ${PAGE.width} 0 0 ${PAGE.height} 0 0 cm /Page Do Q`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /XObject << /Page ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`, image, '\nendstream');
  }
  const xref = length;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  offsets.slice(1).forEach(offset => write(`${String(offset).padStart(10, '0')} 00000 n \n`));
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function saveReportPdf(view) {
  const report = readReport(view);
  await Promise.all([400, 600].map(weight => document.fonts.load(`${weight} 12px "Plex Arabic"`, 'ابت123')));
  const url = URL.createObjectURL(await toPdf(drawReport(report)));
  const link = document.createElement('a');
  link.href = url;
  link.download = report.title + '.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
