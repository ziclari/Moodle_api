import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Res,
  UseInterceptors,
  UploadedFile,
  HttpException,
  HttpStatus,
  Headers,
  Redirect,
  Query,
} from '@nestjs/common';
import { MoodleService } from './moodle.service';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import type { File as MulterFile } from 'multer';
import jwt from 'jsonwebtoken';
import * as crypto from 'crypto';

interface SubmitAssignmentBody {
  assignmentId: string;
  userId: string;
  username: string;
}

@Controller('moodle')
export class MoodleController {
  constructor(
    private readonly moodleService: MoodleService,
    private readonly config: ConfigService,
  ) {}

  @Post('launch')
  async launchApp(@Body() body: any, @Res() res: Response) {
    console.log(body);
    const moodleUserId = body.custom_moodleuserid;
    const frontendUrl = this.config.get<string>('moodle.frontendUrl');

    if (!moodleUserId) {
      return res.redirect(`${frontendUrl}/?error=NoUserIdFound`);
    }

    return res.redirect(`${frontendUrl}/?moodleUserId=${moodleUserId}`);
  }

  /*
  @Post('submit')
  @UseInterceptors(FileInterceptor('file'))
  async submitAssignment(
    @UploadedFile() file: MulterFile,
    @Body() body: SubmitAssignmentBody,
    @Headers('authorization') authHeader: string,
  ) {
    const sessionToken = authHeader?.split(' ')[1];

    const decoded = jwt.verify(sessionToken, 'tu-secret-key') as any;
    const { userToken } = decoded;
    if (!file) {
      throw new HttpException('Archivo requerido.', HttpStatus.BAD_REQUEST);
    }
    const assignmentId = parseInt(body.assignmentId, 10);
    const userId = parseInt(body.userId, 10);
    console.log(body);

    if (isNaN(assignmentId) || isNaN(userId)) {
      throw new HttpException('IDs inválidos.', HttpStatus.BAD_REQUEST);
    }
    console.log(userToken);
    await this.moodleService.submitAssignment(assignmentId, userToken, {
      buffer: file.buffer,
      originalname: file.originalname,
      mimetype: file.mimetype,
    });

    return { message: 'Tarea entregada exitosamente.' };
  }
*/
  /**
   * PASO 1: El usuario hace clic en "Iniciar sesión con Moodle"
   * Lo redirigimos a Moodle para que autorice
   */
  @Get('login')
  @Redirect()
  getLoginUrl() {
    // Generar un state único para seguridad (previene CSRF)
    const state = crypto.randomBytes(16).toString('hex');

    // Guardar state en sesión (en producción, usa Redis o DB)
    // Por ahora lo dejamos en memoria, pero necesitarías almacenarlo

    const authUrl = this.moodleService.getAuthorizationUrl(state);

    return { url: authUrl };
  }
  @Get(':moodleUserId')
  async getUserName(@Param('moodleUserId') moodleUserId: string) {
    console.log(moodleUserId);
    if (isNaN(Number(moodleUserId))) {
      return { name: 'ID inválido' };
    }
    const name = await this.moodleService.getUserName(moodleUserId);
    return { name };
  }
  /**
   * PASO 2: Moodle redirige aquí después que el usuario autoriza
   * Con el "code" en la URL
   */
  @Get('callback')
  async handleOAuthCallback(
    @Query('code') code: string,
    @Query('state') state: string,
  ) {
    if (!code) {
      throw new HttpException(
        'No authorization code recibido',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      // Intercambiar código por access_token
      const tokenData = await this.moodleService.exchangeCodeForToken(code);

      // Obtener información del usuario
      const userInfo = await this.moodleService.getUserInfo(
        tokenData.access_token,
      );

      // Generar JWT local con los datos
      const sessionToken = jwt.sign(
        {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || null,
          userId: userInfo.id,
          username: userInfo.username,
          email: userInfo.email,
          fullname: userInfo.fullname,
        },
        process.env.JWT_SECRET || 'tu-secret-super-seguro',
        { expiresIn: '12h' },
      );

      // Redirigir al frontend con el token
      return {
        success: true,
        sessionToken,
        user: {
          username: userInfo.username,
          email: userInfo.email,
          fullname: userInfo.fullname,
          userId: userInfo.id,
        },
      };
    } catch (error) {
      throw new HttpException(
        `Error en OAuth callback: ${error.message}`,
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  /**
   * PASO 3: Endpoint para subir tarea (usa sessionToken)
   */
  @Post('submit')
  @UseInterceptors(FileInterceptor('file'))
  async submitAssignment(
    @UploadedFile() file: MulterFile,
    @Body() body: any,
    @Headers('authorization') authHeader: string,
  ) {
    if (!file) {
      throw new HttpException('Archivo requerido.', HttpStatus.BAD_REQUEST);
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new HttpException(
        'Token de sesión requerido: Authorization: Bearer <token>',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const sessionToken = authHeader.split(' ')[1];

    try {
      // Verificar y decodificar el JWT
      const decoded = jwt.verify(
        sessionToken,
        process.env.JWT_SECRET || 'tu-secret-super-seguro',
      ) as any;

      const { accessToken, userId, username, fullname } = decoded;
      const assignmentId = parseInt(body.assignmentId, 10);

      if (isNaN(assignmentId)) {
        throw new HttpException(
          'assignmentId inválido',
          HttpStatus.BAD_REQUEST,
        );
      }

      // Usar el accessToken de OAuth2 para subir la tarea
      await this.moodleService.submitAssignment(
        assignmentId,
        accessToken, // ← Token OAuth2 del usuario
        userId, // ← ID del usuario que está subiendo
        {
          buffer: file.buffer,
          originalname: file.originalname,
          mimetype: file.mimetype,
        },
      );

      return {
        success: true,
        message: `Tarea entregada exitosamente a nombre de ${fullname}`,
      };
    } catch (error) {
      if (error.message.includes('jwt')) {
        throw new HttpException(
          'Sesión expirada. Inicia sesión de nuevo.',
          HttpStatus.UNAUTHORIZED,
        );
      }

      throw new HttpException(
        `Error al entregar tarea: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Refrescar token si está próximo a expirar
   */
  @Post('refresh')
  async refreshToken(@Body() body: { refreshToken: string }) {
    try {
      const newTokenData = await this.moodleService.refreshAccessToken(
        body.refreshToken,
      );

      return {
        access_token: newTokenData.access_token,
        expires_in: newTokenData.expires_in,
      };
    } catch (error) {
      throw new HttpException(
        'Error refrescando token',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  /**
   * Verificar que el token es válido
   */
  @Get('verify')
  verifyToken(@Headers('authorization') authHeader: string) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new HttpException('Token requerido', HttpStatus.UNAUTHORIZED);
    }

    const token = authHeader.split(' ')[1];

    try {
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || 'tu-secret-super-seguro',
      );
      return {
        valid: true,
        user: decoded,
      };
    } catch (error) {
      throw new HttpException(
        'Token inválido o expirado',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
