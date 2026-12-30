import course from '../../../shared/dinosaur-world.json'
import type { Deck, Slide } from '../deck'
import { DINOSAUR_MISSIONS } from '../dinosaur-missions'

/** New intros for the imported models; the historical Dimetrodon deck stays available. */
export async function dinosaurDeck(id: string): Promise<Deck | null> {
  const lesson = course.lessons.find((item) => item.id === id)
  const mission = DINOSAUR_MISSIONS[id]
  if (!lesson || !mission) return null
  // Интро-ролик: файл кладёт конвейер `scripts/lesson-films/film` в Storage
  // (см. docs/LESSON-FILMS.md), а есть ли он у урока — знает Firestore
  // `films/{урок}` (`backend/films.ts`). Нет ролика — колода идёт без слайда.
  const film = await import('../../backend/films').then(({ filmFor }) => filmFor(id)).catch(() => null)
  const filmSlide: Slide[] = film ? [{
    kind: 'video', title: lesson.title, text: 'Смотри: кто это и что он умеет',
    film: id, art: `/art/lesson-${id}.png`, mood: 'happy',
    say: 'Сначала ролик. Бип покажет, кто это, какая у него суперсила и что мы построим. Нажми на ролик.',
  }] : []
  return {
    id: `dinosaur:${id}`,
    title: lesson.title,
    slides: [
      {
        kind: 'cover', title: lesson.title, text: mission.focus,
        art: `/art/lesson-${id}.png`, mood: 'happy',
        say: `Сегодня наш герой — ${lesson.title}. Сначала рассмотрим модель, потом соберём её и научим двигаться.`,
      },
      ...filmSlide,
      {
        kind: 'model', title: 'Рассмотри со всех сторон', text: 'Покрути модель пальцем',
        model: { ldraw: lesson.model },
        say: 'Это модель из твоего набора. Покрути её пальцем. Найди мотор и детали, которые он будет двигать.',
      },
      {
        kind: 'image', title: 'Кто даёт команду?', text: 'Программа → хаб → мотор',
        art: [{ src: '/art/hub.png', label: 'Хаб' }, { src: '/art/part-motor.png', label: 'Мотор' }],
        say: 'Программу мы соберём из блоков. Хаб получит команды и включит мотор. Мотор подключается к одному из двух разъёмов хаба WeDo.',
      },
      {
        kind: 'quiz', title: 'Что начинает движение?',
        options: [
          { art: '/art/part-brick.png', label: 'Кубик' },
          { art: '/art/part-motor.png', label: 'Мотор', right: true },
          { art: '/art/hub.png', label: 'Хаб' },
        ],
        say: 'Хаб передаёт команду. А какая деталь крутится и начинает движение модели?',
        right: 'Да, мотор! Хаб управляет им, а детали передают движение дальше.',
        wrong: 'Посмотри на деталь, у которой крутится ось. Попробуй ещё.',
      },
      {
        kind: 'image', title: mission.focus, text: mission.goal,
        art: `/art/lesson-${id}.png`, mood: 'think',
        say: `${mission.goal} После сборки я покажу блоки и помогу проверить результат.`,
      },
      {
        kind: 'finish', title: 'Начнём собирать?', text: 'Приготовь набор WeDo 2.0',
        button: 'Собираем!', mood: 'cheer',
        say: 'Приготовь детали, мотор и хаб. Нажми зелёную кнопку — собираем нашу модель!',
      },
    ],
  }
}
