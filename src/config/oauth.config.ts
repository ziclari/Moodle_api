import { registerAs } from '@nestjs/config';

export default registerAs('oauth', () => ({
  clientId: process.env.OAUTH_CLIENTID || '123456',
  clientSecret: process.env.OAUTH_CLIENTSECRET || 'abcdef',
  redirectUri:
    process.env.OAUTH_REDIRECTURI || 'http://localhost:3000/auth/callback',
}));
