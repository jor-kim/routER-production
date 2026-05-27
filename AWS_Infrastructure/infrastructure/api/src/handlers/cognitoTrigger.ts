/**
 * Cognito CustomMessage Lambda trigger.
 *
 * This trigger customises the verification email that Cognito sends when a
 * user signs up or is created by an admin.  It is intentionally limited to
 * verification content only — invite emails are sent separately via SES from
 * the Admin handler (`lib/email.ts`).
 */

interface CustomMessageEvent {
  triggerSource: string;
  userPoolId: string;
  userName: string;
  request: {
    userAttributes: Record<string, string>;
    codeParameter: string;
    usernameParameter?: string;
  };
  response: {
    smsMessage: string | null;
    emailMessage: string | null;
    emailSubject: string | null;
  };
}

export async function handler(event: CustomMessageEvent): Promise<CustomMessageEvent> {
  console.log("Cognito CustomMessage trigger invoked", JSON.stringify(event, null, 2));

  const email = event.request.userAttributes.email;
  if (!email) {
    console.warn("No email attribute found, skipping customization");
    return event;
  }

  const code = event.request.codeParameter;

  switch (event.triggerSource) {
    case "CustomMessage_SignUp":
    case "CustomMessage_AdminCreateUser":
    case "CustomMessage_ResendCode":
      event.response.emailSubject = "routER – Verify your email";
      event.response.emailMessage = buildEmailHtml(
        "Verify your email",
        `Welcome to routER. Your verification code is:`,
        code,
      );
      console.log("Customized verification email for", email);
      break;

    case "CustomMessage_ForgotPassword":
      event.response.emailSubject = "routER – Reset your password";
      event.response.emailMessage = buildEmailHtml(
        "Reset your password",
        `You requested to reset your password. Your reset code is:`,
        code,
      );
      console.log("Customized password reset email for", email);
      break;

    case "CustomMessage_UpdateUserAttribute":
      event.response.emailSubject = "routER – Verify your new email";
      event.response.emailMessage = buildEmailHtml(
        "Verify your new email",
        `Please verify your new email address. Your code is:`,
        code,
      );
      console.log("Customized email update email for", email);
      break;

    default:
      console.log("Unknown trigger source, using default:", event.triggerSource);
      break;
  }

  console.log("Returning response:", JSON.stringify(event.response, null, 2));
  return event;
}

function buildEmailHtml(title: string, message: string, code: string): string {
  return `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#333;">
      <h2 style="color:#c41e3a;border-bottom:2px solid #c41e3a;padding-bottom:10px;">routER</h2>
      <p style="font-size:16px;">${message}</p>
      <div style="background:#f4f4f4;padding:20px;text-align:center;border-radius:8px;margin:20px 0;">
        <span style="font-size:32px;font-weight:bold;letter-spacing:4px;color:#c41e3a;">${code}</span>
      </div>
      <p style="font-size:14px;color:#666;">
        If you did not request this, please ignore this email.
      </p>
      <hr style="border:none;border-top:1px solid #eee;margin-top:20px;" />
      <p style="font-size:12px;color:#999;">&copy; ${new Date().getFullYear()} routER EMS</p>
    </div>
  `;
}
