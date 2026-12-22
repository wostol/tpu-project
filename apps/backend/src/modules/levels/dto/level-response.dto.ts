import { ApiProperty } from "@nestjs/swagger";

/**
 * LevelResponseDto — уровень программы «Сибирские Львы».
 *
 * B-023: уровни управляются админ-CRUD'ом (справочник «Уровни и призы»).
 */
export class LevelResponseDto {
  @ApiProperty({ example: 1, description: "ID уровня" })
  id!: number;

  @ApiProperty({ example: "Золотой лев", description: "Название уровня" })
  name!: string;

  @ApiProperty({ example: 3500, description: "Порог уровня в баллах" })
  minPoints!: number;

  @ApiProperty({
    example: "Скидка 10% в магазине мерча",
    description: "Описание",
    required: false,
    nullable: true,
  })
  description!: string | null;

  @ApiProperty({ example: 17, description: "Бонус к зачёту по физ-ре, %" })
  bonusPercent!: number;

  @ApiProperty({
    example: "Сумка для обуви",
    description: "Приз уровня",
    required: false,
    nullable: true,
  })
  prize!: string | null;

  @ApiProperty({ example: "#d4a017", description: "Цвет уровня (HEX)" })
  color!: string;

  @ApiProperty({
    example: "gold",
    description: "Машинный код (platinum — скидка ФОЦ, B-021)",
    required: false,
    nullable: true,
  })
  code!: string | null;
}
