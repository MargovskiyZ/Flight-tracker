/**
 * Flight Tracker: email intake for Gmail (free, runs in your Google account).
 *
 * Email a Google Flights link and/or screenshot to your "+flights" address
 * (e.g. you+flights@gmail.com). Every 5 minutes this script picks it up, sends it to your
 * tracker, and replies in the same thread with what it added.
 *
 * Setup: script.google.com > New project > paste this file > fill in CONFIG >
 *        run installTrigger() once and approve the Gmail permissions.
 */
const CONFIG = {
  SITE: "https://YOUR-PROJECT.vercel.app",  // your Vercel URL, no trailing slash
  INTAKE_TOKEN: "PASTE_INTAKE_TOKEN",       // same value as INTAKE_TOKEN in Vercel
  ADDRESS: "you+flights@gmail.com",         // the address you email flights to
  ALLOWED_SENDERS: [],                      // extra senders besides yourself, e.g. ["you@work.com"]
  REPLY: true,                              // reply with a confirmation
  LABEL: "Flight Tracker",
};

function checkFlightEmails() {
  const me = Session.getActiveUser().getEmail().toLowerCase();
  const allowed = [me].concat(CONFIG.ALLOWED_SENDERS.map(function (s) { return s.toLowerCase(); }));
  const label = GmailApp.getUserLabelByName(CONFIG.LABEL) || GmailApp.createLabel(CONFIG.LABEL);
  const threads = GmailApp.search('to:' + CONFIG.ADDRESS + ' newer_than:3d -label:"' + CONFIG.LABEL + '"', 0, 20);

  threads.forEach(function (thread) {
    const results = [];
    thread.getMessages().forEach(function (msg) {
      if (msg.getDate() < new Date(Date.now() - 3 * 86400000)) return;  // only recent mail
      const from = (msg.getFrom().match(/<([^>]+)>/) || [null, msg.getFrom()])[1].toLowerCase().trim();
      if (allowed.indexOf(from) === -1) { msg.markRead(); return; }  // ignore anyone else

      const text = [msg.getSubject(), msg.getPlainBody()].join("\n").slice(0, 20000);
      const images = msg.getAttachments({ includeInlineImages: true }).filter(function (a) {
        return /^image\//.test(a.getContentType());
      });

      if (!images.length) {
        results.push(send({ text: text, source: "email" }));
      } else {
        images.forEach(function (img, i) {
          const bytes = img.getBytes();
          if (bytes.length > 3 * 1024 * 1024) {
            results.push("Skipped " + img.getName() + ": over 3 MB. Send a smaller screenshot or the link.");
            return;
          }
          results.push(send({
            text: i === 0 ? text : "",  // the link/body goes with the first screenshot
            image: Utilities.base64Encode(bytes),
            mimeType: img.getContentType(),
            source: "email",
          }));
        });
      }
      msg.markRead();
    });
    thread.addLabel(label);
    if (CONFIG.REPLY && results.length) {
      thread.reply(results.join("\n\n") + "\n\n" + CONFIG.SITE);
    }
  });
}

function send(payload) {
  try {
    const res = UrlFetchApp.fetch(CONFIG.SITE + "/api/intake", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + CONFIG.INTAKE_TOKEN },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    const body = JSON.parse(res.getContentText() || "{}");
    return body.summary || body.error || ("HTTP " + res.getResponseCode());
  } catch (e) {
    return "Error: " + e;
  }
}

/** Run once to check the inbox every 5 minutes. */
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "checkFlightEmails") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("checkFlightEmails").timeBased().everyMinutes(5).create();
  checkFlightEmails();
}
