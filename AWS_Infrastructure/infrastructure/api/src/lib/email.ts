import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

/**
 * Invite emails via SES are opt-in. Without SES (or VPC endpoint / verified identity),
 * calling SES can hang or fail and has caused API Gateway timeouts.
 *
 * To turn on after SES is configured: set env `SEND_INVITE_EMAIL=true` and verify
 * `INVITE_FROM_EMAIL` / `InviteFromEmail` in the stack.
 */
/** @returns true if SES accepted the message, false if sending was skipped */
export async function sendInviteEmail(params: {
  to: string;
  userType: "manager" | "driver";
  signupLink: string;
}): Promise<boolean> {
  if (process.env.SEND_INVITE_EMAIL !== "true") {
    return false;
  }

  const from = process.env.INVITE_FROM_EMAIL;
  if (!from) {
    throw new Error("Missing env INVITE_FROM_EMAIL (SES verified sender)");
  }

  const ses = new SESClient({});

  const roleLabel = params.userType === "driver" ? "Driver" : "Manager";
  const subject = `routER – You're invited (${roleLabel})`;
  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;">
      <h2 style="color:#c41e3a;">routER – ${roleLabel} Invitation</h2>
      <p>You have been invited as a <strong>${roleLabel}</strong>.</p>
      <p>
        <a href="${params.signupLink}"
           style="display:inline-block;padding:12px 24px;background:#c41e3a;color:#fff;text-decoration:none;border-radius:8px;">
          Complete Sign Up
        </a>
      </p>
      <p style="font-size:12px;color:#666;">
        If the button doesn't work, copy and paste this link:<br/>
        ${params.signupLink}
      </p>
    </div>
  `;

  await ses.send(
    new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [params.to] },
      Message: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: {
          Html: { Data: html, Charset: "UTF-8" },
        },
      },
    }),
  );
  return true;
}
