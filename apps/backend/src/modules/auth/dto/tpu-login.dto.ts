import { IsString, IsNotEmpty, IsOptional } from "class-validator";

/**
 * DTO для входа через TPU OAuth (code flow с PKCE).
 * Endpoint: POST /api/auth/login
 *
 * Тело: { code, codeVerifier, state? }
 *
 * state — обязателен по доке ТПУ для обмена token.
 * Фронтенд (AuthHandler.oauthCodeHandler) возвращает state из URL callback.
 */
export class TpuLoginDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  codeVerifier!: string;

  @IsString()
  @IsOptional()
  state?: string;
}
