import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

delete process.env.FD_LEAD_TIME;
delete process.env.REVIEW_LEAD_TIME_DAYS;

const require = createRequire(import.meta.url);
const email = require('../services/email');

const EDIT = 'https://creaturecycles.co.uk/apps/frame-designer.html?design=abcdef12-rest&resume=tok';
const CHECKOUT = 'https://tools.example/api/designs/abcdef12-rest/checkout?resume=tok';
const EDIT_HTML = 'https://creaturecycles.co.uk/apps/frame-designer.html?design=abcdef12-rest&amp;resume=tok';
const CHECKOUT_HTML = 'https://tools.example/api/designs/abcdef12-rest/checkout?resume=tok';
const INPUT = { customerName: 'Ada Lovelace', designName: 'Night <Train>', editUrl: EDIT };

// The flag-ON save email, copied from the template before the shop link toggle.
const ON_TEXT = `Hi Ada,

Your frame design Night <Train> is saved with Creature Cycles.

You can come back to it whenever you like — the geometry, parts selection and drawings stay with this design. No rush.

Edit or revisit your design:
${EDIT}

Ready to order design files? Continue to checkout for the parts that are live on the shop (chainstay–BB yoke and seatstay yoke today). Dropouts are coming soon.
${CHECKOUT}

Design files are delivered within 5 working days of payment.

Questions? Reply to this email or use the contact form on creaturecycles.co.uk — we’re in Corris, Mid Wales.

Thanks,
Creature Cycles
info@creaturecycles.co.uk`;

const ON_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Your Creature Cycles design is saved</title></head>
<body style="font-family:monospace;background:#f4f4f4;padding:40px 0;margin:0;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Open it again to edit, or continue to checkout when you’re ready.</div>
  <table width="600" align="center" style="background:#fff;border-radius:8px;padding:40px;border:1px solid #ddd;">
    <tr><td>
      <img src="https://creaturecycles.co.uk/wp-content/uploads/2026/10/creature-logo-email-1.png" width="220" height="37" alt="Creature Cycles" style="display:block;width:220px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;margin:0 0 4px;">
      <p style="color:#666;font-size:13px;margin-top:0;">Bespoke Frame Design Files</p>
      <hr style="border:none;border-top:1px solid #eee;margin:24px 0;">
      <p style="font-size:15px;color:#222;">Hi Ada,</p>
      <p style="font-size:15px;color:#222;line-height:1.6;">Your frame design <strong>Night &lt;Train&gt;</strong> is saved with Creature Cycles.</p>
      <p style="font-size:15px;color:#222;line-height:1.6;">
        You can come back to it whenever you like — the geometry, parts selection and drawings stay with this design. No rush.
      </p>
      <p style="font-size:15px;color:#222;line-height:1.6;">
        <strong>Edit or revisit your design</strong><br>
        Open the Frame Designer with this design loaded and keep refining angles, lengths or which parts you want.
      </p>
      <div style="text-align:center;margin:24px 0;">
        <a href="${EDIT_HTML}"
           style="display:inline-block;background:#fff;color:#111;text-decoration:none;
                  padding:12px 28px;border-radius:4px;font-family:monospace;font-size:14px;
                  font-weight:bold;border:2px solid #111;">
          Edit design
        </a>
      </div>
      <p style="font-size:15px;color:#222;line-height:1.6;">
        <strong>Ready to order design files?</strong><br>
        Continue to checkout for the parts that are live on the shop (chainstay–BB yoke and seatstay yoke today). Dropouts are coming soon — they’ll join the same flow when they’re ready.
      </p>
      <div style="text-align:center;margin:24px 0;">
        <a href="${CHECKOUT_HTML}"
           style="display:inline-block;background:#111;color:#fff;text-decoration:none;
                  padding:14px 32px;border-radius:4px;font-family:monospace;font-size:15px;
                  font-weight:bold;">
          Take me to checkout
        </a>
      </div>
      <p style="font-size:15px;color:#222;line-height:1.6;">Design files are delivered within 5 working days of payment.</p>
      <p style="font-size:13px;color:#666;line-height:1.6;">
        If a button doesn’t work, copy this link into your browser:<br>
        Edit: <a href="${EDIT_HTML}" style="color:#333;">${EDIT_HTML}</a><br>
        Checkout: <a href="${CHECKOUT_HTML}" style="color:#333;">${CHECKOUT_HTML}</a>
      </p>
      <p style="font-size:14px;color:#555;line-height:1.6;">
        Questions? Reply to this email or use the contact form on creaturecycles.co.uk — we’re in Corris, Mid Wales.
      </p>
      <p style="font-size:14px;color:#222;line-height:1.6;">
        Thanks,<br>
        Creature Cycles<br>
        <a href="mailto:info@creaturecycles.co.uk" style="color:#333;">info@creaturecycles.co.uk</a>
      </p>
    </td></tr>
  </table>
</body>
</html>`;

test('the save email with a checkout link is exactly the approved one', () => {
  const message = email.designSavedMessage({ ...INPUT, checkoutUrl: CHECKOUT });
  assert.equal(message.subject, 'Your Creature Cycles design is saved');
  assert.equal(message.preheader, 'Open it again to edit, or continue to checkout when you’re ready.');
  assert.equal(message.text, ON_TEXT);
  assert.equal(message.html, ON_HTML);
});

test('with no checkout link the email has the edit link and no ordering copy', () => {
  for (const checkoutUrl of [null, undefined, '']) {
    const message = email.designSavedMessage({ ...INPUT, checkoutUrl });
    assert.equal(message.subject, 'Your Creature Cycles design is saved');
    assert.equal(message.preheader, 'Open it again to edit whenever you like.');
    assert.equal(message.text, `Hi Ada,

Your frame design Night <Train> is saved with Creature Cycles.

You can come back to it whenever you like — the geometry, parts selection and drawings stay with this design. No rush.

Edit or revisit your design:
${EDIT}

Ordering design files from the shop is paused for now.

Questions? Reply to this email or use the contact form on creaturecycles.co.uk — we’re in Corris, Mid Wales.

Thanks,
Creature Cycles
info@creaturecycles.co.uk`);

    const body = message.text + message.html;
    assert.equal(/checkout/i.test(body), false);
    assert.equal(body.includes('/api/designs/'), false);
    assert.equal(/delivered within|working days|Ready to order/i.test(body), false);
    assert.equal(/null|undefined/.test(body), false);

    // Everything around the order block is the ON template, unchanged.
    const start = ON_HTML.indexOf('      <p style="font-size:15px;color:#222;line-height:1.6;">\n        <strong>Ready to order');
    const end = ON_HTML.indexOf('      <p style="font-size:13px;color:#666;line-height:1.6;">');
    const expected = (ON_HTML.slice(0, start)
      + '      <p style="font-size:15px;color:#222;line-height:1.6;">Ordering design files from the shop is paused for now.</p>\n'
      + ON_HTML.slice(end))
      .replace('Open it again to edit, or continue to checkout when you’re ready.', 'Open it again to edit whenever you like.')
      .replace(`<br>\n        Checkout: <a href="${CHECKOUT_HTML}" style="color:#333;">${CHECKOUT_HTML}</a>`, '');
    assert.equal(message.html, expected);
    assert.ok(message.html.includes(`href="${EDIT_HTML}"`));
  }
});
