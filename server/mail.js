import nodemailer from 'nodemailer';

export const mailReady = () => Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

let transport;
/** Sends through Gmail with an app password, so no domain is needed. */
export async function sendMail({ to, subject, text, html }) {
  transport ??= nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  await transport.sendMail({ from: { name: 'Sovereign', address: process.env.GMAIL_USER }, to, subject, text, html });
}

export const resetMail = (link) => ({
  subject: 'Reset your Sovereign password',
  text: `Someone asked to reset the password for your Sovereign account.\n\nChoose a new password here:\n${link}\n\nThe link works once and expires in 1 hour. If this was not you, ignore this email and your password stays the same.`,
  html: `<div style="font-family:Georgia,serif;max-width:480px;margin:auto;padding:28px;border:1px solid #d9dde3;border-top:6px solid #c9962b;color:#22262c">
<h1 style="font-weight:400;font-size:24px;margin:0 0 12px">Reset your password</h1>
<p style="font-family:Arial,sans-serif;line-height:1.5">Someone asked to reset the password for your Sovereign account.</p>
<p style="margin:22px 0"><a href="${link}" style="font-family:Arial,sans-serif;background:#e0b040;color:#2b1e02;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
<p style="font-family:Arial,sans-serif;line-height:1.5;font-size:14px;color:#59606b">The link works once and expires in 1 hour. If this was not you, ignore this email and your password stays the same.</p></div>`,
});
