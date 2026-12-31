import nodemailer from 'nodemailer';

const gmail = () => Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
/** On your own computer, emails are printed in the terminal instead of sent. A live site never does this, because the links are private. */
const printing = () => !gmail() && !process.env.VERCEL && process.env.NODE_ENV !== 'production';
export const mailReady = () => gmail() || printing();

let transport;
/** Sends through Gmail with an app password, so no domain is needed. */
export async function sendMail({ to, subject, text, html }) {
  if (printing()) { console.log(`\n--- Email to ${to}: ${subject}\n${text}\n---\n`); return; }
  transport ??= nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  await transport.sendMail({ from: { name: 'Sovereign', address: process.env.GMAIL_USER }, to, subject, text, html });
}

const letter = ({ subject, title, intro, action, link, end }) => ({
  subject,
  text: `${intro}\n\n${action}:\n${link}\n\n${end}`,
  html: `<div style="font-family:Georgia,serif;max-width:480px;margin:auto;padding:28px;border:1px solid #d9dde3;border-top:6px solid #c9962b;color:#22262c">
<h1 style="font-weight:400;font-size:24px;margin:0 0 12px">${title}</h1>
<p style="font-family:Arial,sans-serif;line-height:1.5">${intro}</p>
<p style="margin:22px 0"><a href="${link}" style="font-family:Arial,sans-serif;background:#e0b040;color:#2b1e02;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:bold">${action}</a></p>
<p style="font-family:Arial,sans-serif;line-height:1.5;font-size:14px;color:#59606b">${end}</p></div>`,
});
export const resetMail = (link) => letter({
  subject: 'Reset your Sovereign password', title: 'Reset your password', link, action: 'Choose a new password',
  intro: 'Someone asked to reset the password for your Sovereign account.',
  end: 'The link works once and expires in 1 hour. If this was not you, ignore this email and your password stays the same.',
});
export const verifyMail = (link) => letter({
  subject: 'Confirm your email for Sovereign', title: 'Confirm your email', link, action: 'Confirm this email',
  intro: 'This email address was used to create a Sovereign account.',
  end: 'The link works once and expires in 24 hours. If you did not create an account, ignore this email.',
});

/** Finishes work after the reply is sent. Vercel stops a function once it has replied unless it is told to wait. */
export function later(work) {
  const quiet = work.catch((e) => console.error('Email failed:', e.message));
  const wait = globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil;
  if (wait) { wait(quiet); return undefined; }
  return process.env.VERCEL ? quiet : undefined;
}
