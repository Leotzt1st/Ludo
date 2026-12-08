import React from 'react'

export const diceStyles = {classic:'Clássico',ruby:'Rubi',ocean:'Oceano',gold:'Dourado'}
export const isPhoto = (value) => typeof value === 'string' && value.startsWith('data:image/jpeg;base64,')

export function Avatar({value}) {
  return isPhoto(value) ? <img className="avatar-photo" src={value} alt=""/> : value
}

async function photoFrom(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8*1024*1024) {
    throw new Error('Escolha uma imagem JPEG, PNG ou WebP de até 8 MB.')
  }
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    const side = Math.min(bitmap.width,bitmap.height)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0,0,64,64)
    ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,64,64)
    return canvas.toDataURL('image/jpeg',.7)
  } finally { bitmap.close() }
}

export function PhotoPicker({onPhoto,onError}) {
  return <label className="photo-picker">Escolher foto
    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
      const file = event.target.files[0]
      event.target.value = ''
      if (!file) return
      try {
        const photo = await photoFrom(file)
        if (!isPhoto(photo) || photo.length > 6500) throw new Error('Não foi possível preparar a foto.')
        await onPhoto(photo)
      } catch (error) { onError(error.message) }
    }}/>
  </label>
}
