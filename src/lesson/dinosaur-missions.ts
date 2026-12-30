/** Small, finite motor experiments. Each uses one WeDo motor in port 1 or 2. */
export interface DinosaurMission {
  readonly focus: string
  readonly goal: string
  readonly seconds: number
  readonly speed: number
  readonly repeats: number
  readonly pause: number
  readonly light?: number
}

export const DINOSAUR_MISSIONS: Readonly<Record<string, DinosaurMission>> = {
  dimetrodon: { focus: 'Первые шаги', goal: 'Оживи диметродона на 3 секунды, затем останови его.', seconds: 3, speed: 35, repeats: 1, pause: 1 },
  sauropod: { focus: 'Движение и пауза', goal: 'Зауропод двигается, отдыхает и снова двигается. Повтори два раза.', seconds: 2, speed: 40, repeats: 2, pause: 1 },
  plesiosaurus: { focus: 'Ритм движения', goal: 'Включи движение плезиозавра на 3 секунды. После паузы повтори.', seconds: 3, speed: 35, repeats: 2, pause: 1 },
  stegosaurus: { focus: 'Время движения', goal: 'Стегозавр двигается 4 секунды и сам останавливается. Попробуй изменить время.', seconds: 4, speed: 35, repeats: 1, pause: 1 },
  pteranodon: { focus: 'Три повтора', goal: 'Мотор птеранодона включается три раза, каждый раз на 2 секунды.', seconds: 2, speed: 35, repeats: 3, pause: 1 },
  parasaurolophus: { focus: 'Световой сигнал', goal: 'Зажги зелёный свет на хабе, затем запусти паразауролофа на 3 секунды.', seconds: 3, speed: 35, repeats: 1, pause: 1, light: 6 },
  meganeura: { focus: 'Короткие движения', goal: 'Меганевра делает три коротких движения с паузами между ними.', seconds: 1, speed: 35, repeats: 3, pause: 1 },
  triceratops: { focus: 'Длинная пауза', goal: 'Трицератопс двигается 3 секунды, отдыхает 2 секунды и повторяет.', seconds: 3, speed: 40, repeats: 2, pause: 2 },
  meiolania: { focus: 'Настрой скорость', goal: 'Начни со скорости 30. Подбери скорость, на которой мейолания движется плавно.', seconds: 2, speed: 30, repeats: 2, pause: 2 },
  't-rex': { focus: 'Команда из блоков', goal: 'Задай скорость, время и два повтора для тираннозавра. В конце — остановка.', seconds: 3, speed: 45, repeats: 2, pause: 1 },
  'dino-x': { focus: 'Твой эксперимент', goal: 'Придумай свой ритм для Дино-X: измени время, паузу и число повторов.', seconds: 4, speed: 40, repeats: 3, pause: 1, light: 3 },
}
