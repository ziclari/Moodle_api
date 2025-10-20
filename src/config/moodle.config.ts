import { registerAs } from '@nestjs/config';

export default registerAs('moodle', () => ({
  baseUrl: process.env.MOODLE_BASE_URL,
  token: process.env.MOODLE_TOKEN,
  clientId: process.env.OAUTH_CLIENT_ID,
  clientSecret: process.env.OAUTH_CLIENT_SECRET,
  redirectUri: process.env.OAUTH_REDIRECT_URI,
  frontendUrl: process.env.FRONTEND_URL,
  ltiSecret: process.env.LTI_SECRET,
}));
