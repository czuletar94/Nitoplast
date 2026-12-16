import { jsPDF } from 'jspdf';
import { GlobalConfig, Invoice } from '../types/nitoplast';
import { formatCOP, formatDate, formatNumber } from './format';

async function loadLogoDataUrl(): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timeout = window.setTimeout(() => resolve(null), 1500);
      img.onload = () => {
        window.clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: canvas.width,
            height: canvas.height,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      img.src = '/assets/aistudio/image_da423da9.png';
    });
  } catch {
    return null;
  }
}

export async function downloadInvoicePdf(invoice: Invoice, config: GlobalConfig): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const logo = await loadLogoDataUrl();
  let y = 16;

  // Header Left: Logo + Company Details
  if (logo && logo.width > 0 && logo.height > 0) {
    const logoH = 14;
    const logoW = Math.min(54, (logo.width / logo.height) * logoH);
    doc.addImage(logo.dataUrl, 'PNG', margin, y, logoW, logoH);
    y += logoH + 3;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(config.empresaNombre, margin, y + 6);
    y += 11;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(config.empresaNombre, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIT: ${config.empresaNit}`, margin, y + 4.5);
  doc.text(config.empresaDireccion, margin, y + 9);
  doc.text(`Tel: ${config.empresaTelefono} | ${config.empresaEmail}`, margin, y + 13.5);

  // Header Right: Invoice Box
  const boxW = 66;
  const boxX = pageWidth - margin - boxW;
  const boxY = 16;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(boxX, boxY, boxW, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('FACTURA DE VENTA', boxX + boxW / 2, boxY + 6.5, { align: 'center' });

  doc.setFontSize(14);
  doc.setTextColor(4, 120, 87);
  doc.text(invoice.numeroFactura, boxX + boxW / 2, boxY + 13.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Emision: ${formatDate(invoice.fechaEmision)}`, boxX + boxW / 2, boxY + 19, {
    align: 'center',
  });
  doc.text(
    `Pedido: ${invoice.pedidoCodigo} | ${invoice.estadoPago}`,
    boxX + boxW / 2,
    boxY + 24,
    { align: 'center' }
  );

  y = Math.max(y + 18, boxY + 34);

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Client Info Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('DATOS DEL CLIENTE', margin + 4, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.clienteNombre, margin + 4, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Documento / NIT: ${invoice.clienteNit}`, margin + 4, y + 16.5);
  doc.text(`Telefono: ${invoice.clienteTelefono}`, margin + 4, y + 21);

  const addrLines = doc.splitTextToSize(`Direccion: ${invoice.clienteDireccion}`, contentWidth / 2 - 6);
  doc.text(addrLines, margin + contentWidth / 2, y + 11.5);

  y += 31;

  // Product Table Header
  const colCodeX = margin + 3;
  const colProdX = margin + 36;
  const colQtyX = margin + 124;
  const colUnitX = margin + 153;
  const colSubX = pageWidth - margin - 3;

  const drawTableHeader = (posY: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, posY, contentWidth, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('CODIGO', colCodeX, posY + 5.3);
    doc.text('PRODUCTO / DESCRIPCION', colProdX, posY + 5.3);
    doc.text('CANT.', colQtyX, posY + 5.3, { align: 'right' });
    doc.text('V. UNITARIO', colUnitX, posY + 5.3, { align: 'right' });
    doc.text('SUBTOTAL', colSubX, posY + 5.3, { align: 'right' });
    return posY + 8;
  };

  y = drawTableHeader(y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  invoice.items.forEach((item, idx) => {
    const prodLines = doc.splitTextToSize(item.productoNombre, 72);
    const rowHeight = Math.max(8, prodLines.length * 4.2 + 4);

    if (y + rowHeight > pageHeight - 48) {
      doc.addPage();
      y = 18;
      y = drawTableHeader(y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
    }

    doc.setTextColor(71, 85, 105);
    doc.text(item.productoCodigo, colCodeX, y + 5.2);

    doc.setTextColor(15, 23, 42);
    doc.text(prodLines, colProdX, y + 5.2);

    doc.text(formatNumber(item.cantidad), colQtyX, y + 5.2, { align: 'right' });
    doc.text(formatCOP(item.precioUnitario), colUnitX, y + 5.2, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.text(formatCOP(item.subtotal), colSubX, y + 5.2, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
    y += rowHeight;
  });

  y += 8;

  // Totals Block
  const totalsW = 72;
  const totalsX = pageWidth - margin - totalsW;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', totalsX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCOP(invoice.subtotal), pageWidth - margin, y, { align: 'right' });

  y += 6;
  doc.setTextColor(71, 85, 105);
  doc.text(`IVA (${invoice.tasaIva}%):`, totalsX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCOP(invoice.iva), pageWidth - margin, y, { align: 'right' });

  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.line(totalsX, y, pageWidth - margin, y);
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(4, 120, 87);
  doc.text('TOTAL FACTURA:', totalsX, y);
  doc.text(formatCOP(invoice.total), pageWidth - margin, y, { align: 'right' });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${config.empresaNombre} - Gracias por su compra. Medellin, Colombia.`,
    pageWidth / 2,
    pageHeight - 14,
    { align: 'center' }
  );

  doc.save(`${invoice.numeroFactura}.pdf`);
}
