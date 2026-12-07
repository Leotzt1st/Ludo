import {io} from 'socket.io-client'
export const socket = io({autoConnect:false,auth:{token:localStorage.getItem('arena-session')}})

socket.on('session', ({token}) => {
  localStorage.setItem('arena-session',token)
  socket.auth = {token}
})

export async function request(event, data = {}) {
  if (!socket.connected) throw new Error('Sem conexão com o servidor.')
  const reply = await socket.timeout(5000).emitWithAck(event,data)
  if (!reply.ok) throw new Error(reply.error)
  return reply.data
}
