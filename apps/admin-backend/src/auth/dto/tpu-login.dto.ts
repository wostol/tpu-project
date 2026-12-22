import { IsNotEmpty, IsString } from 'class-validator'

/**
 * DTO для входа через TPU OAuth (code flow с PKCE).
 * Endpoint: POST /api/auth/login
 *
 * Тело: { code, codeVerifier }
 *
 * Фронтенд получает `code` от TPU после редиректа с authorize-страницы,
 * `codeVerifier` — это PKCE-верифаер, сгенерированный фронтендом перед
 * редиректом. Бэкенд обменивает их на access_token через TPU token endpoint.
 */
export class TpuLoginDto {
  @IsString()
  @IsNotEmpty()
  code!: string

  @IsString()
  @IsNotEmpty()
  codeVerifier!: string
}
