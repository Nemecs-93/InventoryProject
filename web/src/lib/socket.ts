import { io } from 'socket.io-client'

const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

export function connectStockRoomSocket(accessToken: string) {
  return io(apiUrl, {
    auth: { token: accessToken },
  })
}
