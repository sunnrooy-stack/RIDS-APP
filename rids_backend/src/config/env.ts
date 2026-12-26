import * as dotenv from 'dotenv';

dotenv.config();

export type OtpProvider = 'sandbox' | 'msg91' | 'twilio' | 'fast2sms' | 'openwa';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  corsOrigin: string;
  databasePath: string;
  jwtSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresIn: string;
  driverApiKey: string;
  otpProvider: OtpProvider;
  customerOtpProvider: OtpProvider;
  driverOtpProvider: OtpProvider;
  otpTtlSeconds: number;
  otpResendCooldownSeconds: number;
  otpExposeInSandbox: boolean;
  msg91AuthKey: string;
  msg91TemplateId: string;
  fast2smsApiKey: string;
  fast2smsRoute: 'q' | 'otp' | 'dlt';
  fast2smsSenderId: string;
  fast2smsTemplateId: string;
  driverFast2smsApiKey: string;
  driverFast2smsRoute: 'q' | 'otp' | 'dlt';
  driverFast2smsSenderId: string;
  driverFast2smsTemplateId: string;
  openwaBaseUrl: string;
  openwaApiKey: string;
  openwaAppSlug: string;
  driverOpenwaBaseUrl: string;
  driverOpenwaApiKey: string;
  driverOpenwaAppSlug: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioVerifyServiceSid: string;
  paymentProvider: 'sandbox' | 'razorpay';
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  googleMapsApiKey: string;
  fcmProjectId: string;
  fcmClientEmail: string;
  fcmPrivateKey: string;
  safetyAlertWebhookUrl: string;
  safetySupportPhone: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const jwtSecret =
    process.env.JWT_SECRET ?? 'rids-dev-jwt-secret-change-in-production-32chars';

  if (nodeEnv === 'production') {
    if (
      !process.env.JWT_SECRET ||
      process.env.JWT_SECRET.length < 32 ||
      process.env.JWT_SECRET.includes('replace-with')
    ) {
      throw new Error(
        'FATAL: JWT_SECRET must be set to a strong >=32 char secret in production.',
      );
    }
    if (process.env.OTP_EXPOSE_IN_SANDBOX === 'true') {
      throw new Error(
        'FATAL: OTP_EXPOSE_IN_SANDBOX must never be enabled in production.',
      );
    }
  }

  const otpProvider =
    ((process.env.OTP_PROVIDER as OtpProvider | undefined) ?? 'sandbox');
  const customerOtpProvider: OtpProvider =
    nodeEnv === 'test'
      ? otpProvider
      : ((process.env.CUSTOMER_OTP_PROVIDER as OtpProvider | undefined) ||
          otpProvider);
  const driverOtpProvider: OtpProvider =
    nodeEnv === 'test'
      ? otpProvider
      : ((process.env.DRIVER_OTP_PROVIDER as OtpProvider | undefined) ||
          otpProvider);

  return {
    nodeEnv,
    port: parseInt(process.env.PORT ?? '3000', 10),
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    databasePath: process.env.DATABASE_PATH ?? './data/rids.sqlite',
    jwtSecret,
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '1d',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
    driverApiKey:
      process.env.DRIVER_API_KEY ?? 'rids-dev-driver-api-key-change-me',
    otpProvider,
    customerOtpProvider,
    driverOtpProvider,
    otpTtlSeconds: parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10),
    otpResendCooldownSeconds: parseInt(
      process.env.OTP_RESEND_COOLDOWN_SECONDS ?? '30',
      10,
    ),
    otpExposeInSandbox: process.env.OTP_EXPOSE_IN_SANDBOX === 'true',
    msg91AuthKey: process.env.MSG91_AUTH_KEY ?? '',
    msg91TemplateId: process.env.MSG91_TEMPLATE_ID ?? '',
    fast2smsApiKey: process.env.FAST2SMS_API_KEY ?? '',
    fast2smsRoute:
      (process.env.FAST2SMS_ROUTE as 'q' | 'otp' | 'dlt') ?? 'q',
    fast2smsSenderId: process.env.FAST2SMS_SENDER_ID ?? 'RIDSIN',
    fast2smsTemplateId: process.env.FAST2SMS_TEMPLATE_ID ?? '',
    driverFast2smsApiKey:
      process.env.DRIVER_FAST2SMS_API_KEY ?? process.env.FAST2SMS_API_KEY ?? '',
    driverFast2smsRoute:
      (process.env.DRIVER_FAST2SMS_ROUTE as 'q' | 'otp' | 'dlt') ??
      (process.env.FAST2SMS_ROUTE as 'q' | 'otp' | 'dlt') ??
      'q',
    driverFast2smsSenderId:
      process.env.DRIVER_FAST2SMS_SENDER_ID ?? 'RIDSIN',
    driverFast2smsTemplateId: process.env.DRIVER_FAST2SMS_TEMPLATE_ID ?? '',
    openwaBaseUrl: process.env.OPENWA_OTP_BASE_URL ?? '',
    openwaApiKey: process.env.OPENWA_OTP_API_KEY ?? '',
    openwaAppSlug: process.env.OPENWA_OTP_APP_SLUG ?? '',
    driverOpenwaBaseUrl:
      process.env.DRIVER_OPENWA_OTP_BASE_URL ||
      process.env.OPENWA_OTP_BASE_URL ||
      '',
    driverOpenwaApiKey:
      process.env.DRIVER_OPENWA_OTP_API_KEY ||
      process.env.OPENWA_OTP_API_KEY ||
      '',
    driverOpenwaAppSlug:
      process.env.DRIVER_OPENWA_OTP_APP_SLUG ||
      process.env.OPENWA_OTP_APP_SLUG ||
      '',
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN ?? '',
    twilioVerifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID ?? '',
    paymentProvider:
      (process.env.PAYMENT_PROVIDER as 'sandbox' | 'razorpay') ?? 'sandbox',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID ?? '',
    razorpayKeySecret:
      process.env.RAZORPAY_KEY_SECRET ?? 'rids_sandbox_razorpay_secret',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? '',
    fcmProjectId: process.env.FCM_PROJECT_ID ?? '',
    fcmClientEmail: process.env.FCM_CLIENT_EMAIL ?? '',
    fcmPrivateKey: process.env.FCM_PRIVATE_KEY ?? '',
    safetyAlertWebhookUrl: process.env.SAFETY_ALERT_WEBHOOK_URL ?? '',
    safetySupportPhone: process.env.SAFETY_SUPPORT_PHONE ?? '+911800000743',
  };
}
