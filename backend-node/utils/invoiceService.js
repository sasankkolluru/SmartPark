const PDFDocument = require('pdfkit');
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
});

function formatDuration(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatDate(date) {
  return new Date(date).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata'
  });
}

async function generateInvoicePDF(booking, user, slot) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const buffers = [];
      doc.on('data', d => buffers.push(d));
      doc.on('end', () => resolve(Buffer.concat(buffers)));

      const duration = booking.exitTime
        ? formatDuration(new Date(booking.exitTime) - new Date(booking.startTime))
        : formatDuration(new Date(booking.endTime) - new Date(booking.startTime));

      // ─── Header ───────────────────────────────────────────────────────
      doc.rect(0, 0, 595, 120).fill('#1d4ed8');
      doc.fill('white').font('Helvetica-Bold').fontSize(26).text('SmartPark Pro', 50, 35);
      doc.font('Helvetica').fontSize(11).fillColor('#bfdbfe').text('AI Powered Smart Parking Management', 50, 68);
      doc.fillColor('#93c5fd').fontSize(10).text('PARKING INVOICE', 50, 90);

      // Invoice number badge
      doc.rect(430, 30, 120, 30).fill('#1e40af');
      doc.fill('white').font('Helvetica-Bold').fontSize(9)
        .text(`INV-${booking._id.toString().slice(-8).toUpperCase()}`, 435, 40);

      // ─── Invoice Details ──────────────────────────────────────────────
      doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(13).text('Invoice Details', 50, 145);
      doc.moveTo(50, 162).lineTo(545, 162).strokeColor('#e2e8f0').lineWidth(1).stroke();

      doc.fillColor('#64748b').font('Helvetica').fontSize(10);
      const left = 50, right = 300;

      doc.font('Helvetica-Bold').fillColor('#1e293b').text('Billed To:', left, 175);
      doc.font('Helvetica').fillColor('#374151')
        .text(user.fullName, left, 191)
        .text(user.email, left, 206)
        .text(user.phoneNumber, left, 221);

      doc.font('Helvetica-Bold').fillColor('#1e293b').text('Booking Reference:', right, 175);
      doc.font('Helvetica').fillColor('#374151')
        .text(`#${booking._id.toString().slice(-10).toUpperCase()}`, right, 191)
        .text(`Date: ${formatDate(booking.startTime)}`, right, 206)
        .text(`Status: ${booking.paymentStatus === 'Paid' ? '✓ PAID' : 'PENDING'}`, right, 221);

      // ─── Parking Summary Table ────────────────────────────────────────
      doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(13).text('Parking Summary', 50, 255);
      doc.moveTo(50, 272).lineTo(545, 272).strokeColor('#e2e8f0').lineWidth(1).stroke();

      // Table header
      doc.rect(50, 278, 495, 28).fill('#f1f5f9');
      doc.fill('#374151').font('Helvetica-Bold').fontSize(9)
        .text('DESCRIPTION', 60, 287)
        .text('DETAILS', 220, 287)
        .text('AMOUNT', 470, 287, { width: 65, align: 'right' });

      const rows = [
        { desc: 'Parking Zone', detail: `Zone ${slot.zone} — Slot ${slot.zone}${slot.number}`, amount: '' },
        { desc: 'Vehicle', detail: `${user.vehicleType} — ${user.vehicleNumber}`, amount: '' },
        { desc: 'Entry Time', detail: formatDate(booking.startTime), amount: '' },
        { desc: 'Exit Time', detail: booking.exitTime ? formatDate(booking.exitTime) : '—', amount: '' },
        { desc: 'Duration', detail: duration, amount: '' },
        { desc: 'Base Rate (3 hrs)', detail: '₹50.00', amount: '₹50.00' },
      ];

      if (booking.overtimeHours > 0) {
        rows.push({ desc: `Overtime (${booking.overtimeHours}h extra)`, detail: `${booking.overtimeHours} × ₹100/hr`, amount: `₹${booking.overtimeCharge}.00` });
      }

      let rowY = 310;
      rows.forEach((row, i) => {
        if (i % 2 === 0) doc.rect(50, rowY - 2, 495, 22).fill('#fafafa');
        doc.fill('#374151').font('Helvetica').fontSize(9)
          .text(row.desc, 60, rowY + 4)
          .text(row.detail, 220, rowY + 4);
        if (row.amount) doc.text(row.amount, 470, rowY + 4, { width: 65, align: 'right' });
        rowY += 22;
      });

      doc.moveTo(50, rowY).lineTo(545, rowY).strokeColor('#cbd5e1').lineWidth(0.5).stroke();
      rowY += 10;

      // Total
      doc.rect(370, rowY, 175, 35).fill('#1d4ed8');
      doc.fill('white').font('Helvetica-Bold').fontSize(11)
        .text('TOTAL PAYABLE', 380, rowY + 8)
        .text(`₹${booking.finalAmount || 50}.00`, 470, rowY + 8, { width: 65, align: 'right' });

      rowY += 50;

      // Payment status
      const paidColor = booking.paymentStatus === 'Paid' ? '#059669' : '#dc2626';
      doc.rect(50, rowY, 495, 32).fill(booking.paymentStatus === 'Paid' ? '#ecfdf5' : '#fef2f2');
      doc.rect(50, rowY, 4, 32).fill(paidColor);
      doc.fill(paidColor).font('Helvetica-Bold').fontSize(11)
        .text(booking.paymentStatus === 'Paid'
          ? '✓ Payment Received — Thank You!'
          : '⚠ Payment Pending', 65, rowY + 10);

      rowY += 50;

      // ─── Thank You Note ───────────────────────────────────────────────
      doc.rect(50, rowY, 495, 80).fill('#f0f9ff').stroke();
      doc.fill('#0369a1').font('Helvetica-Bold').fontSize(12).text('Thank You for Choosing SmartPark Pro! 🙏', 60, rowY + 15);
      doc.fill('#0c4a6e').font('Helvetica').fontSize(10)
        .text('We hope you had a smooth and convenient parking experience.', 60, rowY + 33)
        .text('Drive safely and we look forward to serving you again!', 60, rowY + 48);
      doc.fill('#0369a1').font('Helvetica-Bold').fontSize(9)
        .text('smartparkpro.com | support@smartpark.com | +91-9000000001', 60, rowY + 63);

      // ─── Footer ───────────────────────────────────────────────────────
      doc.rect(0, 760, 595, 82).fill('#0f172a');
      doc.fill('#94a3b8').font('Helvetica').fontSize(8)
        .text('This is a computer-generated invoice. No signature required.', 50, 775)
        .text('SmartPark Pro © 2026 · AI Powered Parking Management System', 50, 790);
      doc.fill('#3b82f6').font('Helvetica-Bold').fontSize(9)
        .text(`Invoice generated: ${formatDate(new Date())}`, 50, 806);

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

exports.sendInvoiceEmail = async (booking, user, slot, adminEmail) => {
  try {
    const pdfBuffer = await generateInvoicePDF(booking, user, slot);
    const duration = booking.exitTime
      ? formatDuration(new Date(booking.exitTime) - new Date(booking.startTime))
      : '—';

    await transporter.sendMail({
      from: `"SmartPark Pro" <${process.env.GMAIL_USER}>`,
      to: user.email,
      cc: adminEmail || '',
      subject: `🧾 SmartPark Pro Invoice — ₹${booking.finalAmount || 50} | Slot ${slot.zone}${slot.number} | ${user.vehicleNumber}`,
      html: `
        <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0f172a;padding:30px;">
          <div style="max-width:560px;margin:0 auto;background:#1e293b;border-radius:16px;overflow:hidden;border:1px solid #334155;">
            <div style="background:linear-gradient(135deg,#1d4ed8,#2563eb);padding:30px;text-align:center;">
              <div style="font-size:36px;margin-bottom:8px;">🧾</div>
              <h1 style="margin:0;color:#fff;font-size:22px;">Parking Invoice</h1>
              <p style="color:#bfdbfe;margin:6px 0 0;font-size:13px;">SmartPark Pro — AI Powered Parking</p>
            </div>
            <div style="padding:30px;">
              <h2 style="color:#f1f5f9;font-size:18px;margin:0 0 8px;">Thank You, ${user.fullName}! 🎉</h2>
              <p style="color:#94a3b8;font-size:14px;line-height:1.6;margin:0 0 24px;">
                Your parking session has been completed successfully. Your invoice is attached as PDF.
              </p>
              <table style="width:100%;border-collapse:collapse;font-size:14px;">
                ${[
                  ['Zone / Slot', `Zone ${slot.zone} — Slot ${slot.zone}${slot.number}`],
                  ['Vehicle', `${user.vehicleType} · ${user.vehicleNumber}`],
                  ['Entry Time', formatDate(booking.startTime)],
                  ['Exit Time', booking.exitTime ? formatDate(booking.exitTime) : '—'],
                  ['Duration', duration],
                  ['Base Fare (3 hrs)', '₹50.00'],
                  ...(booking.overtimeHours > 0 ? [['Overtime (' + booking.overtimeHours + 'hr @ ₹100)', `₹${booking.overtimeCharge}.00`]] : []),
                  ['Total Amount Paid', `₹${booking.finalAmount || 50}`],
                  ['Payment Status', booking.paymentStatus],
                ].map(([k, v]) => `
                  <tr>
                    <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #334155;">${k}</td>
                    <td style="padding:10px 0;color:#f1f5f9;font-weight:600;text-align:right;border-bottom:1px solid #334155;">${v}</td>
                  </tr>
                `).join('')}
              </table>
              <div style="margin-top:24px;background:#0f172a;border-radius:12px;padding:16px;text-align:center;">
                <p style="color:#10b981;font-size:15px;font-weight:700;margin:0;">✅ Payment Confirmed by Admin</p>
                <p style="color:#94a3b8;font-size:12px;margin:6px 0 0;">Invoice PDF attached — Keep for your records</p>
              </div>
            </div>
            <div style="background:#0f172a;padding:16px;text-align:center;border-top:1px solid #1e293b;">
              <p style="color:#475569;font-size:11px;margin:0;">© 2026 SmartPark Pro · Drive Safe! 🚗</p>
            </div>
          </div>
        </div>
      `,
      attachments: [{
        filename: `SmartPark_Invoice_${booking._id.toString().slice(-8).toUpperCase()}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      }],
    });
    console.log(`Invoice sent to ${user.email}${adminEmail ? ' + admin CC: ' + adminEmail : ''}`);
    return true;
  } catch (err) {
    console.error('Invoice email failed:', err.message);
    return false;
  }
};
