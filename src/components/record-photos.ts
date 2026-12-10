import { deleteForm,esc } from './ui'
import { db } from '../services/db'

const slots = ['1.jpg','2.jpg','3.jpg']
const bucket = () => db!.storage.from('lesson-photos')

async function photoNames(id: string) {
  const {data,error}=await bucket().list(id,{limit:3})
  if (error) throw new Error('Não foi possível acessar as fotos. Confira a migração 010 e tente novamente.')
  return slots.filter(slot=>data.some(file=>file.name===slot))
}

export async function recordPhotos(id: string, canRemove: boolean) {
  try {
    const photos=await photoNames(id)
    const images=await Promise.all(photos.map(async (name,index)=>{
      const {data}=await bucket().createSignedUrl(id+'/'+name,900)
      return `<figure>${data ? `<a href="${esc(data.signedUrl)}" target="_blank" rel="noopener noreferrer"><img src="${esc(data.signedUrl)}" alt="Foto ${index+1} da aula" loading="lazy"></a>` : '<p>Foto indisponível</p>'}
        ${canRemove ? deleteForm('delete-photo',id+'/'+name,'Remover foto','A foto será removida do registro da aula.') : ''}</figure>`
    }))
    return {remaining:slots.length-photos.length,
      gallery:images.length ? `<section class="card section"><h2>Fotos da aula</h2><div class="record-photos">${images.join('')}</div></section>` : ''}
  } catch {
    return {remaining:0,gallery:'<p class="meta">Não foi possível carregar as fotos deste registro.</p>'}
  }
}

export function photoInput(remaining: number) {
  if (!remaining) return ''
  return `<label class="field"><span>Fotos da aula (opcional)</span>
    <input class="file-input w-full" name="photos" type="file" accept="image/jpeg,image/png,image/webp" ${remaining>1?'multiple':''}>
    <small class="meta">${remaining===1?'Você pode anexar mais uma foto.':`Você pode anexar até ${remaining} fotos.`}</small></label>`
}

async function compress(file: File) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>20_000_000) {
    throw new Error('Selecione imagens JPEG, PNG ou WebP de até 20 MB.')
  }
  const url=URL.createObjectURL(file)
  try {
    const img=new Image()
    img.src=url
    await img.decode().catch(()=>{ throw new Error('Não foi possível abrir uma das imagens selecionadas.') })
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight))
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d',{alpha:false})!
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    for (const quality of [0.78,0.62,0.45]) {
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
      if (blob && blob.size<=500000) return blob
    }
    throw new Error('Não foi possível comprimir uma das fotos. Escolha uma imagem menor.')
  } finally { URL.revokeObjectURL(url) }
}

export async function prepareRecordPhotos(id: string, files: File[]) {
  if (!files.length) return []
  const used=id ? await photoNames(id) : []
  if (files.length>slots.length-used.length) throw new Error('Cada registro pode ter até três fotos.')
  const images: Blob[]=[]
  for (const file of files) images.push(await compress(file))
  return images
}

export async function uploadRecordPhotos(id: string, images: Blob[]) {
  const used=await photoNames(id)
  const free=slots.filter(slot=>!used.includes(slot))
  let added=0
  for (const [index,image] of images.slice(0,free.length).entries()) {
    const {error}=await bucket().upload(id+'/'+free[index],image,{contentType:'image/jpeg',upsert:false,cacheControl:'60'})
    if (error) break
    added++
  }
  return added
}

export async function removeRecordPhoto(path: string) {
  const {data,error}=await bucket().remove([path])
  if (error || !data?.length) throw new Error('Não foi possível remover a foto.')
}
