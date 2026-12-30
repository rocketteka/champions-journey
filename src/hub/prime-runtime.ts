/**
 * Библиотека `robot` — но живёт она не здесь, а на самом хабе.
 *
 * На WeDo этот код был в браузере: блок «крутить вперёд» дёргал метод, метод
 * писал байты в BLE. На SPIKE Prime так нельзя — команды «крути мотор» в его
 * протоколе нет вовсе. Программа ребёнка целиком уезжает на хаб файлом и там
 * исполняется, а вниз, к нам, приходит только то, что она напечатала.
 *
 * Поэтому этот файл — строка с питоном, которая приклеивается сверху к
 * сгенерированной из блоков программе. Имена методов те же самые, что и были
 * (`robot.forward()`, `robot.wait()`, `robot.tilt_forward()`), потому что
 * генератор из блоков их уже умеет и переписывать его не пришлось.
 *
 * ## Почему прелюдия сама разбирается, какая под ней прошивка
 *
 * У Prime два несовместимых питона, и снаружи их не различить:
 *
 * - 3.x: `import motor`, `motor.run(port.A, 500)`, скорость в градусах в секунду;
 * - 2.x: `from spike import Motor`, `Motor('A').start_at_power(50)`, в процентах.
 *
 * Гадать из браузера бессмысленно: хаб — единственный, кто знает правду.
 * Прелюдия пробует новый API, откатывается на старый и печатает, что выбрала.
 * Одна ветка выбирается один раз при импорте, дальше её стоимость нулевая.
 */

/** Метка подсветки блока. Runner её ловит и не показывает ребёнку. */
export const HIGHLIGHT_MARK = '\x1e'

/**
 * Прелюдия. Едет на хаб перед каждой программой.
 *
 * Держать её отдельным файлом на хабе и импортировать было бы аккуратнее, но
 * тогда «Запустить» иногда заливало бы две вещи вместо одной, а если файл
 * потёрли из приложения LEGO — падало бы с невнятным ImportError. Пара
 * килобайт лишними не будут: заливка всё равно занимает меньше секунды.
 */
export const RUNTIME = `# --- CJ runtime ---
import time

_API = 0
try:
    import motor
    from hub import port
    _API = 3
except Exception:
    try:
        from spike import Motor
        _API = 2
    except Exception:
        _API = 0

def _mark(block_id):
    # Подсветка блока в редакторе: строка уезжает в консоль, её ловит браузер.
    print('${HIGHLIGHT_MARK}' + block_id)

class _Robot:
    """То же, что было на WeDo, только исполняется на хабе."""

    # Скорость ребёнок задаёт в процентах, как раньше. Мотор на прошивке 3.x
    # хочет градусы в секунду: 100% — это 1000, чуть ниже предела среднего мотора.
    SCALE = 10
    # Ближе этого «что-то близко». Датчик меряет в миллиметрах, 100 мм — ладонь.
    NEAR_MM = 100
    # Наклон считается наклоном начиная с этого угла.
    TILT_DEG = 30

    # Буквы портов. У WeDo их было два и они были цифрами, здесь шесть и буквы —
    # ровно так же, как написано на самом хабе рядом с гнездом.
    LETTERS = ('A', 'B', 'C', 'D', 'E', 'F')

    def __init__(self):
        # Скорость и направление — у каждого порта свои. Одна пара на весь хаб,
        # как было на WeDo, означала бы, что два мотора нельзя крутить
        # по-разному, а «подъёмный кран» и «луноход» из семестра — это ровно
        # два мотора, которые должны ехать в разные стороны.
        self._speed = {}
        self._dir = {}
        self._motors = {}
        self._any = None
        self._distance = None
        self._color = None
        self._force = None
        self._warned = {}

    # ------------------------------------------------------------- поиск

    def _ports(self):
        return (port.A, port.B, port.C, port.D, port.E, port.F)

    def _warn(self, key, message):
        """Сказать один раз за программу.

        Молчащий датчик — худший случай для ребёнка: программа работает,
        ошибок нет, робот не реагирует, и понять, что датчик просто не воткнут,
        неоткуда. Печатаем в консоль, она приезжает в урок обычной строкой.
        Один раз, потому что зовут нас из цикла по сто раз в секунду.
        """
        if key in self._warned:
            return
        self._warned[key] = True
        print(message)

    def _find(self, probe):
        """Первый порт, на котором проба не бросила исключение."""
        for p in self._ports():
            try:
                probe(p)
                return p
            except Exception:
                pass
        return None

    # ------------------------------------------------------------- мотор

    def _open(self, letter):
        """Мотор на этом порту или None, если там пусто или воткнуто другое."""
        try:
            if _API == 3:
                p = getattr(port, letter)
                # Спрашиваем угол: на пустом порту и на датчике это бросит.
                motor.absolute_position(p)
                return p
            m = Motor(letter)
            m.get_position()
            return m
        except Exception:
            return None

    def _resolve(self, where):
        """Буква порта. None — «любой»: первый найденный мотор, и дальше он же."""
        if where is None:
            # Ищем один раз за программу: если ребёнок выдернет провод посреди
            # урока, честнее встать с ошибкой, чем молча уехать на другой мотор.
            if self._any is None:
                for letter in self.LETTERS:
                    if self._open(letter) is not None:
                        self._any = letter
                        break
            if self._any is None:
                raise Exception('Мотор не воткнут. Вставь его в любой порт и запусти снова.')
            return self._any
        letter = str(where).strip().upper()
        if letter not in self.LETTERS:
            raise Exception('Нет порта ' + str(where) + '. Порты называются A, B, C, D, E, F.')
        return letter

    def _handle(self, letter):
        if letter not in self._motors:
            found = self._open(letter)
            if found is None:
                raise Exception('В порту ' + letter + ' мотора нет. Посмотри, туда ли воткнут провод.')
            self._motors[letter] = found
        return self._motors[letter]

    def speed(self, value, where=None):
        letter = self._resolve(where)
        try:
            value = float(value)
        except Exception:
            value = 0
        self._speed[letter] = max(0, min(100, value))
        # Если мотор уже крутится — скорость меняется сразу, как было на WeDo.
        if self._running(letter):
            self.on(letter)

    def _running(self, letter):
        try:
            h = self._handle(letter)
            if _API == 3:
                return abs(motor.velocity(h)) > 0
            return abs(h.get_speed()) > 0
        except Exception:
            return False

    # У forward и backward первый аргумент — порт, но до шести портов там была
    # скорость, и robot.forward(80) написано и в справке, и в готовых программах.
    # Поэтому смотрим на тип: число — это скорость, буква — порт.
    # Обратные кавычки тут стоять не могут: весь этот файл — один шаблонный
    # литерал TypeScript, и первая же кавычка закрывает его посреди питона.
    def _split(self, where, value):
        if isinstance(where, (int, float)):
            return None, where
        return where, value

    def forward(self, where=None, value=None):
        where, value = self._split(where, value)
        letter = self._resolve(where)
        if value is not None:
            self.speed(value, letter)
        self._dir[letter] = 1
        self.on(letter)

    def backward(self, where=None, value=None):
        where, value = self._split(where, value)
        letter = self._resolve(where)
        if value is not None:
            self.speed(value, letter)
        self._dir[letter] = -1
        self.on(letter)

    def on(self, where=None):
        letter = self._resolve(where)
        h = self._handle(letter)
        # Умолчания те же, что были на WeDo: 60 процентов вперёд.
        power = self._speed.get(letter, 60) * self._dir.get(letter, 1)
        if _API == 3:
            motor.run(h, int(power * self.SCALE))
        else:
            h.start_at_power(int(power))

    def off(self, where=None):
        letter = self._resolve(where)
        h = self._handle(letter)
        if _API == 3:
            motor.stop(h)
        else:
            h.stop()

    def stop(self, where=None):
        self.off(where)

    # -------------------------------------------------------------- пауза

    def wait(self, seconds):
        try:
            seconds = float(seconds)
        except Exception:
            seconds = 0
        time.sleep(max(0, seconds))

    # --------------------------------------------------------- звук и экран

    def sound(self, note, seconds=0.5):
        try:
            note = int(note)
            seconds = float(seconds)
        except Exception:
            return
        try:
            from hub import sound as _sound
            _sound.beep(note, int(seconds * 1000), 100)
        except Exception:
            try:
                _hub.speaker.beep(note, seconds)
            except Exception:
                pass
        time.sleep(seconds)

    def screen(self, what):
        """Экран пять на пять. У WeDo его не было вовсе."""
        try:
            from hub import light_matrix
        except Exception:
            return
        if what in (None, '', 0, '0', 'OFF'):
            try:
                light_matrix.clear()
            except Exception:
                pass
            return
        # Рожицы у прошивки свои, и как они называются — зависит от версии.
        # Не нашлось — пишем словом: показать хоть что-то лучше, чем промолчать.
        image = {'HEART': 'IMAGE_HEART', 'HAPPY': 'IMAGE_HAPPY', 'SAD': 'IMAGE_SAD'}.get(str(what))
        if image is not None:
            try:
                light_matrix.show_image(getattr(light_matrix, image))
                return
            except Exception:
                pass
        try:
            light_matrix.write(str(what))
        except Exception:
            pass

    # У WeDo была цветная лампочка, у Prime её нет. Блок остался, чтобы старые
    # мастерские детей открывались, и теперь пишет цифру на экране.
    def led(self, index):
        if index in (0, '0'):
            self.screen(None)
        else:
            self.screen(index)

    # ------------------------------------------------------------- датчики

    def _angles(self):
        """(тангаж, крен) в градусах. На Prime гироскоп встроен в хаб."""
        try:
            if _API == 3:
                from hub import motion_sensor
                yaw, pitch, roll = motion_sensor.tilt_angles()
                return (pitch / 10.0, roll / 10.0)
            return (_hub.motion_sensor.get_pitch_angle(), _hub.motion_sensor.get_roll_angle())
        except Exception:
            return (0.0, 0.0)

    def tilt(self):
        pitch, roll = self._angles()
        t = self.TILT_DEG
        if pitch > t:
            return 'вперёд'
        if pitch < -t:
            return 'назад'
        if roll > t:
            return 'вправо'
        if roll < -t:
            return 'влево'
        return 'ровно'

    def tilt_forward(self):
        return self.tilt() == 'вперёд'

    def tilt_backward(self):
        return self.tilt() == 'назад'

    def tilt_left(self):
        return self.tilt() == 'влево'

    def tilt_right(self):
        return self.tilt() == 'вправо'

    def tilt_none(self):
        return self.tilt() == 'ровно'

    def distance(self):
        """Расстояние в миллиметрах. Датчика нет — считаем, что далеко."""
        try:
            if _API == 3:
                import distance_sensor
                if self._distance is None:
                    self._distance = self._find(distance_sensor.distance)
                if self._distance is None:
                    self._warn('distance', 'Расстояние не меряю: датчик не воткнут ни в один порт.')
                    return 9999
                mm = distance_sensor.distance(self._distance)
            else:
                from spike import DistanceSensor
                if self._distance is None:
                    for name in ('A', 'B', 'C', 'D', 'E', 'F'):
                        try:
                            s = DistanceSensor(name)
                            s.get_distance_cm()
                            self._distance = s
                            break
                        except Exception:
                            pass
                if self._distance is None:
                    self._warn('distance', 'Расстояние не меряю: датчик не воткнут ни в один порт.')
                    return 9999
                cm = self._distance.get_distance_cm()
                mm = 9999 if cm is None else cm * 10
        except Exception:
            return 9999
        # Датчик отдаёт -1, когда перед ним пусто. Это «очень далеко», не «вплотную».
        return 9999 if mm is None or mm < 0 else mm

    def is_near(self):
        return self.distance() < self.NEAR_MM

    def is_far(self):
        return not self.is_near()

    # ------------------------------------------------------------ ожидание

    def _until(self, ready):
        # Пауза между проверками обязательна: без неё цикл съедает процессор
        # хаба целиком, и «Стоп» из браузера доходит через раз.
        while not ready():
            time.sleep(0.05)

    def wait_tilt(self, direction):
        self._until(lambda: self.tilt() == direction)

    def wait_near(self):
        self._until(self.is_near)

    def wait_far(self):
        self._until(self.is_far)

    def wait_pressed(self):
        self._until(self.pressed)

    def wait_released(self):
        self._until(lambda: not self.pressed())

    def pressed(self):
        """Датчик силы. На WeDo такого не было."""
        try:
            import force_sensor
        except Exception:
            self._warn('force', 'Эта прошивка хаба не знает датчик силы.')
            return False
        if self._force is None:
            self._force = self._find(force_sensor.force)
        if self._force is None:
            self._warn('force', 'Кнопку не вижу: датчик силы не воткнут ни в один порт.')
            return False
        try:
            return force_sensor.pressed(self._force)
        except Exception:
            # Провод выдернули посреди программы: порт надо искать заново.
            self._force = None
            return False

    # Датчик отдаёт номер, ребёнок думает словом. Список короткий нарочно:
    # бирюзовый с синим и розовый с красным датчик путает, и ребёнок решает,
    # что сломался робот, а не что два цвета похожи.
    COLORS = {'чёрный': 0, 'синий': 3, 'зелёный': 6, 'жёлтый': 7, 'красный': 9, 'белый': 10}

    def is_color(self, name):
        want = self.COLORS.get(name)
        return want is not None and self.color() == want

    def color(self):
        """Что видит датчик цвета. -1 — не понял."""
        try:
            import color_sensor
        except Exception:
            self._warn('color', 'Эта прошивка хаба не знает датчик цвета.')
            return -1
        if self._color is None:
            self._color = self._find(color_sensor.color)
        if self._color is None:
            self._warn('color', 'Цвет не вижу: датчик цвета не воткнут ни в один порт.')
            return -1
        try:
            return color_sensor.color(self._color)
        except Exception:
            self._color = None
            return -1

    def battery(self):
        try:
            from hub import battery
            return battery.charge()
        except Exception:
            return 0

robot = _Robot()

def _finish():
    # Встать обязаны все моторы, чем бы программа ни кончилась: ошибкой,
    # «Стопом» или просто концом. Иначе ребёнок ловит модель руками.
    #
    # Проходим по всем шести портам, а не по тем, что программа трогала:
    # мотор мог быть запущен и до неё, прошлым запуском, который прервали.
    for letter in _Robot.LETTERS:
        try:
            robot.off(letter)
        except Exception:
            pass
`

/**
 * Собрать то, что уедет на хаб.
 *
 * Тело оборачивается в try/finally: без этого прерванная кнопкой «Стоп»
 * программа оставляла бы мотор крутиться, потому что хаб просто снимает
 * задачу и ничего за ней не убирает.
 */
export function buildProgram(body: string): string {
  const lines = body.trim() ? body.trimEnd().split('\n') : ['pass']
  const indented = lines.map((line) => (line.trim() ? `    ${line}` : '')).join('\n')
  return `${RUNTIME}
print('API', _API)

try:
${indented}
finally:
    _finish()
`
}
