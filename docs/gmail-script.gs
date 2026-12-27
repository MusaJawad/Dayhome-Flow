/**
 * Sends DayhomeFlow's account emails from the Gmail account that owns this script.
 * How to set it up: docs/email-setup.md
 */

// Run this once. It asks for permission, sends you a test email and prints the secret for Render.
function setup() {
  const properties = PropertiesService.getScriptProperties();
  let secret = properties.getProperty("SECRET");
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    properties.setProperty("SECRET", secret);
  }

  MailApp.sendEmail(
    Session.getEffectiveUser().getEmail(),
    "DayhomeFlow email works",
    "This account can now send DayhomeFlow's emails.",
    { name: "DayhomeFlow" }
  );
  console.log("Email__GmailScriptSecret: " + secret);
}

function doPost(event) {
  try {
    const mail = JSON.parse(event.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    if (!secret || mail.secret !== secret) return answer({ ok: false, error: "Wrong secret" });

    MailApp.sendEmail(mail.to, mail.subject, mail.text, { name: "DayhomeFlow" });
    return answer({ ok: true });
  } catch (error) {
    return answer({ ok: false, error: String(error) });
  }
}

function answer(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
