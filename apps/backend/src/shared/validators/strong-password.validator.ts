import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from "class-validator";

/**
 * StrongPassword — парольная политика для админ-аккаунтов (B-030, ТЗ IS.01.03).
 *
 * Требования: 8+ символов, латиница, заглавные и строчные буквы, цифры.
 * Срок действия 90 дней и блокировка после 3 попыток — операционные
 * политики, реализуются в admin-модуле (UsersAdminController) при
 * создании/ротации паролей.
 */
@ValidatorConstraint({ name: "StrongPassword", async: false })
export class StrongPasswordConstraint implements ValidatorConstraintInterface {
  validate(password: string): boolean {
    if (typeof password !== "string" || password.length < 8) return false;
    return (
      /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password)
    );
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} должен содержать минимум 8 символов, заглавные и строчные латинские буквы и цифры`;
  }
}
