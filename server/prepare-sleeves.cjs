// Optional asset build: node server/prepare-sleeves.cjs <input-dir> <output-dir>
// Requires sharp. Cache the former canvas mask once, keeping the original VP8 data.
const fs = require('node:fs/promises')
const path = require('node:path')
const sharp = require('sharp')

function mask(data,w,h,black){
  const stack=new Int32Array(w*h), seen=new Uint8Array(w*h)
  let top=0
  function visit(i){
    if(seen[i])return
    seen[i]=1
    const p=4*i, l=data[p+1]
    const a=black?(78-l)/30:(l-123)/38
    if(a>=1)return
    data[p+3]=255*Math.max(0,a)
    if(a<=.35)stack[top++]=i
  }
  for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
  for(let x=0;x<w;x++){visit(x);visit(w*(h-1)+x)}
  while(top){
    const i=stack[--top]
    if(i%w)visit(i-1)
    if(i%w!==w-1)visit(i+1)
    if(i>=w)visit(i-w)
    if(i<w*(h-1))visit(i+w)
  }
}

async function prepare(src,black){
  if(src.toString('ascii',8,16)!=='WEBPVP8 ' || src.readUInt32LE(16)+20!==src.length)
    throw Error('Expected a single, opaque VP8 WebP source')
  const {data,info:{width,height}}=await sharp(src).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  mask(new Uint8ClampedArray(data.buffer,data.byteOffset,data.length),width,height,black)
  // Use only the lossless alpha chunk from the encoder. Recompressing the
  // photograph would degrade the fine detail of the fabric.
  const encoded=await sharp(data,{raw:{width,height,channels:4}}).webp({alphaQuality:100}).toBuffer()
  if(encoded.toString('ascii',12,16)!=='VP8X'||encoded.toString('ascii',30,34)!=='ALPH')
    throw Error('Missing WebP alpha channel')
  const length=encoded.readUInt32LE(34)
  const output=Buffer.concat([encoded.subarray(0,38+length+(length%2)),src.subarray(12)])
  output.writeUInt32LE(output.length-8,4)
  const decoded=await sharp(output).raw().toBuffer()
  if(decoded.length!==data.length)throw Error('Incorrect layer dimensions')
  for(let i=3;i<decoded.length;i+=4)if(decoded[i]!==data[i])throw Error('Alpha mismatch')
  return output
}

async function main(input,output){
  if(!input||!output||path.resolve(input)===path.resolve(output))throw Error('Supply separate input and output directories')
  await fs.mkdir(output,{recursive:true})
  for(const name of await fs.readdir(input)){
    if(!name.endsWith('-sleeve.webp'))continue
    const src=await fs.readFile(path.join(input,name))
    const result=await prepare(src,name.endsWith('-black-sleeve.webp'))
    await fs.writeFile(path.join(output,name),result)
    console.log(name,src.length,result.length)
  }
}
main(...process.argv.slice(2)).catch(err=>{console.error(err);process.exitCode=1})
