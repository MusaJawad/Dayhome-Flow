# Turning on account emails

DayhomeFlow sends two emails: a link to reset a password, and a link to confirm an email address at
signup. Until one of the services below is set up on Render, neither is sent. Signing up and logging
in work either way.

## Free, without a domain: Gmail

Google lets a personal account send to 100 people a day this way.

1. Sign in to the Gmail account the emails should come from. People will see its address.
2. Open <https://script.google.com/home/projects/create>, replace what's there with
   [gmail-script.gs](gmail-script.gs), and save.
3. Pick `setup` beside **Debug**, then **Run**. Allow it to send email. Google warns that it hasn't
   verified the app, because the app is this script: choose **Advanced**, then go to the project.
   You get a test email, and the secret appears in the log.
4. Choose **Deploy**, **New deployment**, type **Web app**. Execute as **Me**, access **Anyone**.
   Deploy and copy the web app address, which ends in `/exec`.
5. On Render, open the API service's **Environment** page and add:

   | Name | Value |
   | --- | --- |
   | `Email__GmailScriptUrl` | the web app address |
   | `Email__GmailScriptSecret` | the secret from step 3 |
   | `FrontendUrl` | `https://dayhome-flow.vercel.app` |

   Save, rebuild and deploy.

If an email doesn't arrive, Render's log says why.

## With your own domain: Resend

Verify the domain at Resend, then set `Email__ResendApiKey`, `Email__From` (such as
`DayhomeFlow <hello@yourdomain.ca>`) and `FrontendUrl`. Resend is used when both are set. Update the
service providers in `dayhomeflow-client/src/pages/PrivacyPage.tsx` when you switch.
