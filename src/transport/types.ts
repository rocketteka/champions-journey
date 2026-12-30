/**
 * Единственное место, которое знает, как байты попадают в хаб.
 * Всё выше по стеку — мотор, датчики, редактор, уроки — про транспорт не знает.
 *
 * Реализация номер один: WebBluetoothTransport (Chrome на десктопе).
 * Реализация номер два, когда дойдём до iPad: NativeBridgeTransport
 * поверх WKScriptMessageHandler в CoreBluetooth. Меняется только этот слой.
 */
/** Что нашлось на хабе при обходе GATT. Для лога первого запуска и отладки прошивок. */
export interface DiscoveredCharacteristic {
  service: string
  characteristic: string
  properties: string[]
}

export interface HubTransport {
  connect(): Promise<void>
  disconnect(): Promise<void>
  write(characteristic: string, data: Uint8Array): Promise<void>
  read(characteristic: string): Promise<DataView>
  subscribe(characteristic: string, cb: (data: DataView) => void): Promise<void>
  /** Есть ли характеристика у этого хаба. Прошивки различаются. */
  has(characteristic: string): boolean
  readonly connected: boolean
  readonly deviceName: string | null
  /** Обрыв связи: и внезапный, и по нашей команде. */
  onDisconnected(cb: () => void): void
  /** Состав прошивки, если транспорт умеет его показать. */
  describe?(): DiscoveredCharacteristic[]
  /** Молча вернуться к тому же хабу, без нового выбора устройства. */
  reconnect?(): Promise<void>
}

export class TransportError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message)
    this.name = 'TransportError'
  }
}
