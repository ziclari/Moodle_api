import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { MoodleFile } from './interfaces/moodle-file.interface';
import FormData from 'form-data';

@Injectable()
export class MoodleService {
  private readonly logger = new Logger(MoodleService.name);
  private readonly apiParams: string;
  private readonly serverUrl: string;
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {
    const token = this.config.get<string>('moodle.token');
    const baseUrlVar = this.config.get<string>('moodle.baseUrl');
    this.clientId = this.config.get<string>('oauth.clientId') || '';
    this.clientSecret = this.config.get<string>('oauth.clientSecret') || '';
    this.redirectUri = this.config.get<string>('oauth.redirectUri') || '';
    this.serverUrl = `${baseUrlVar}/webservice/rest/server.php`;
    this.apiParams = `wstoken=${token}&moodlewsrestformat=json`;
    this.baseUrl = baseUrlVar || '';
  }

  /**
   * PASO 1: Subir archivo al draft del usuario que entrega
   */
  public async uploadFileToDraft(
    file: MoodleFile,
    userId: number,
  ): Promise<number> {
    const draftUrl = `${this.serverUrl}?${this.apiParams}&wsfunction=core_files_get_unused_draft_itemid`;
    let itemid: number;
    let contextid: number;

    try {
      const { data } = await firstValueFrom(this.http.post(draftUrl, {}));
      this.logger.debug(
        'core_files_get_unused_draft_itemid response: ' + JSON.stringify(data),
      );
      if (!data?.itemid) throw new Error('No itemid recibido');
      itemid = Number(data.itemid);
      contextid = Number(data.contextid);
    } catch (e) {
      this.logger.error(
        'Error obtener itemid',
        (e as any)?.response?.data || e.message,
      );
      throw e;
    }

    const uploadUrl = `${this.serverUrl}?${this.apiParams}&wsfunction=core_files_upload`;

    // El API de Moodle espera filecontent en base64 como parámetro directo
    try {
      const base64Content = file.buffer.toString('base64');

      const params = new URLSearchParams();
      params.append('component', 'user');
      params.append('filearea', 'draft');
      params.append('itemid', itemid.toString());
      params.append('filepath', '/');
      params.append('filename', file.originalname);
      params.append('filecontent', base64Content);
      params.append('contextid', contextid.toString()); // ✅ CRÍTICO: agregar contextid

      this.logger.debug(
        'Intentando upload con params: ' +
          JSON.stringify({
            component: 'user',
            filearea: 'draft',
            itemid: itemid,
            contextid: contextid,
            filepath: '/',
            filename: file.originalname,
            filecontent_size: base64Content.length,
          }),
      );

      const { data } = await firstValueFrom(
        this.http.post(uploadUrl, params.toString(), {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          maxBodyLength: Infinity,
        }),
      );

      this.logger.debug('Respuesta Moodle: ' + JSON.stringify(data));

      if (data?.exception) {
        this.logger.error(`Error Moodle: ${data.message}`, data.debuginfo);
        throw new Error(JSON.stringify(data));
      }

      const returnedItemId = data?.itemid ?? data?.[0]?.itemid;
      if (!returnedItemId) throw new Error('No itemid en respuesta');

      this.logger.log(`Archivo subido exitosamente. ItemID: ${returnedItemId}`);
      return Number(returnedItemId);
    } catch (err) {
      this.logger.error(
        'Fallo al subir archivo a Moodle: ' +
          ((err as any)?.response?.data || (err as any)?.message || err),
      );
      throw new Error('Fallo al subir archivo a Moodle');
    }
  }

  /**
   * PASO 2: Guardar entrega final de la tarea usando el itemid
   */
  public async saveSubmission(
    assignmentId: number,
    userId: number,
    itemid: number,
  ) {
    const url = `${this.serverUrl}?${this.apiParams}&wsfunction=mod_assign_save_submission`;

    // Según la documentación REST de Moodle
    const params = new URLSearchParams();
    params.append('assignmentid', assignmentId.toString());
    params.append(
      'plugindata[onlinetext_editor][text]',
      'Entrega desde NestJS',
    );
    params.append('plugindata[onlinetext_editor][format]', '1');
    params.append('plugindata[onlinetext_editor][itemid]', itemid.toString());
    params.append('plugindata[files_filemanager]', itemid.toString());

    this.logger.debug(
      `Intentando guardar entrega con params: assignmentid=${assignmentId}, userid=${userId}, itemid=${itemid}`,
    );

    try {
      const { data } = await firstValueFrom(
        this.http.post(url, params.toString(), {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
        }),
      );

      this.logger.debug('Respuesta saveSubmission: ' + JSON.stringify(data));

      if (data?.exception) {
        this.logger.error(`Error al guardar entrega: ${data.message}`);
        throw new Error(data.message || 'Excepción Moodle');
      }
      this.logger.log(
        `Entrega guardada correctamente para tarea ${assignmentId}`,
      );
      return data;
    } catch (error) {
      this.logger.error(
        'Error al guardar entrega en Moodle',
        (error as any)?.response?.data || error.message,
      );
      throw new Error('Fallo al guardar entrega en Moodle');
    }
  }

  /**
   * Función principal que orquesta subir el archivo y guardar la entrega
   */
  public async submitAssignment(
    assignmentId: number,
    userId: number,
    file: MoodleFile,
    p0: { buffer: any; originalname: any; mimetype: any },
  ) {
    const itemid = await this.uploadFileToDraft(file, userId);
    await this.saveSubmission(assignmentId, userId, itemid);
    this.logger.log(
      `Entrega completa del usuario ${userId} en tarea ${assignmentId}`,
    );
  }

  /**
   * Consultar nombre del usuario por ID
   */
  async getUserName(moodleUserId: string): Promise<string> {
    const url = `${this.serverUrl}?${this.apiParams}&wsfunction=core_user_get_users_by_field&field=id&values[0]=${moodleUserId}`;
    console.log(url);
    const response = await fetch(url);
    console.log(response);
    if (!response.ok) {
      throw new Error(`Error HTTP al consultar Moodle: ${response.statusText}`);
    }

    const data = await response.json();
    const user = data?.[0];
    return user?.fullname || `Usuario desconocido (${moodleUserId})`;
  }

  getAuthorizationUrl(state: string): string {
    const base = `${this.baseUrl}/admin/oauth2/authorize.php`;

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: 'openid profile email',
      state,
    });
    console.log('jiji');
    console.log(`${base}?${params.toString()}`);
    return `${base}?${params.toString()}`;
  }

  async exchangeCodeForToken(code: string) {
    const tokenUrl = `${this.baseUrl}/admin/oauth2/token.php`;
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
    });

    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!res.ok) throw new Error('Error obteniendo token');
    return res.json();
  }

  async getUserInfo(accessToken: string) {
    const res = await fetch(
      `${this.baseUrl}/webservice/rest/server.php?moodlewsrestformat=json&wstoken=${accessToken}&wsfunction=core_webservice_get_site_info`,
    );
    if (!res.ok) throw new Error('Error obteniendo info del usuario');
    return res.json();
  }

  /**
   * Refrescar access_token usando refresh_token
   * Si el access_token expira, puedes obtener uno nuevo sin que el usuario vuelva a autorizar
   */
  async refreshAccessToken(refreshToken: string): Promise<{
    access_token: string;
    expires_in: number;
  }> {
    const tokenUrl = `${this.baseUrl}/oauth/token.php`;

    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });

    try {
      const response = await fetch(tokenUrl, {
        method: 'POST',
        body: params,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      });

      if (!response.ok) {
        throw new Error(`Error HTTP: ${response.statusText}`);
      }

      const data = await response.json();

      if (data?.error) {
        throw new Error(data.error_description || data.error);
      }

      this.logger.log('Access token refrescado');
      return data;
    } catch (error) {
      this.logger.error('Error refrescando token', error.message);
      throw error;
    }
  }
}
