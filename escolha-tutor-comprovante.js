(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.CarometroTutorReceipt=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const cleanName=value=>String(value||'').replace(/^\s*\d+\s*[.\-–)]*\s*/u,'').replace(/\s*[.\-–(]*\s*\d+\s*[.\-–)]*\s*$/u,'').trim();
  const formatDate=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'long',timeStyle:'short'}).format(new Date(value));
  const rounded=(ctx,x,y,w,h,r)=>{
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);
    ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
  };
  const loadPhoto=url=>new Promise(resolve=>{
    if(!url || typeof Image==='undefined'){resolve(null);return;}
    const image=new Image();let done=false;
    const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};
    const timer=setTimeout(()=>finish(null),8000);
    image.crossOrigin='anonymous';image.onload=()=>finish(image);image.onerror=()=>finish(null);image.src=url;
  });
  const drawCentered=(ctx,text,y,width,lineHeight,maxLines=3)=>{
    const words=String(text||'').trim().split(/\s+/).filter(Boolean);
    const lines=[];let line='';
    for(const word of words){
      const candidate=line?`${line} ${word}`:word;
      if(line && ctx.measureText(candidate).width>width){lines.push(line);line=word;}else line=candidate;
    }
    if(line)lines.push(line);
    lines.slice(0,maxLines).forEach((item,index)=>ctx.fillText(item,450,y+index*lineHeight));
    return Math.min(lines.length,maxLines)*lineHeight;
  };
  async function createImage(receipt,photoUrl){
    if(!receipt?.id || !receipt?.chosen_at || !receipt?.tutor) throw new Error('Dados do comprovante incompletos.');
    const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1160;
    const ctx=canvas.getContext('2d');
    const background=ctx.createLinearGradient(0,0,900,1160);background.addColorStop(0,'#e9f3ff');background.addColorStop(1,'#e7f5f0');
    ctx.fillStyle=background;ctx.fillRect(0,0,900,1160);
    rounded(ctx,42,42,816,1076,30);ctx.fillStyle='#fff';ctx.fill();
    rounded(ctx,42,42,816,190,30);ctx.fillStyle='#193b65';ctx.fill();ctx.fillRect(42,175,816,57);
    ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font='800 27px Manrope, sans-serif';ctx.fillText('SISTEMA CARÔMETRO',450,112);
    ctx.font='700 20px Manrope, sans-serif';ctx.fillText('COMPROVANTE DE ESCOLHA DE TUTOR',450,165);
    ctx.fillStyle='#274b76';ctx.font='800 28px Manrope, sans-serif';
    const schoolHeight=drawCentered(ctx,receipt.school||'Escola',278,710,37,2);
    ctx.fillStyle='#1a9c72';ctx.beginPath();ctx.arc(450,390+schoolHeight/2,44,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='800 48px Manrope, sans-serif';ctx.fillText('✓',450,408+schoolHeight/2);
    ctx.fillStyle='#1c6f55';ctx.font='800 30px Manrope, sans-serif';ctx.fillText('Escolha registrada',450,493);
    const photo=await loadPhoto(photoUrl);
    ctx.save();ctx.beginPath();ctx.arc(450,620,84,0,Math.PI*2);ctx.clip();
    ctx.fillStyle='#dceafd';ctx.fillRect(366,536,168,168);
    if(photo){
      const scale=Math.max(168/photo.width,168/photo.height);
      const w=photo.width*scale,h=photo.height*scale;
      ctx.drawImage(photo,450-w/2,620-h/2,w,h);
    }else{
      ctx.fillStyle='#2862a2';ctx.font='800 72px Manrope, sans-serif';ctx.fillText(String(receipt.tutor).trim().charAt(0).toUpperCase(),450,645);
    }
    ctx.restore();
    ctx.fillStyle='#61748a';ctx.font='700 18px Manrope, sans-serif';ctx.fillText('TUTOR(A) ESCOLHIDO(A)',450,744);
    ctx.fillStyle='#173654';ctx.font='800 32px Manrope, sans-serif';drawCentered(ctx,receipt.tutor,786,710,39,2);
    ctx.strokeStyle='#dce7ef';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(105,858);ctx.lineTo(795,858);ctx.stroke();
    ctx.fillStyle='#61748a';ctx.font='700 17px Manrope, sans-serif';ctx.fillText('ESTUDANTE',450,902);
    ctx.fillStyle='#173654';ctx.font='800 24px Manrope, sans-serif';drawCentered(ctx,cleanName(receipt.student),940,710,30,2);
    ctx.fillStyle='#405d78';ctx.font='600 20px Manrope, sans-serif';ctx.fillText(`Turma ${receipt.class||'—'}`,450,1006);
    ctx.font='600 19px Manrope, sans-serif';ctx.fillText(`Escolhido em ${formatDate(receipt.chosen_at)}`,450,1045);
    ctx.fillStyle='#72849a';ctx.font='500 13px Manrope, sans-serif';ctx.fillText(`Registro: ${receipt.id}`,450,1082);
    return new Promise((resolve,reject)=>{try{canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Não foi possível criar a imagem.')),'image/png');}catch(error){reject(error);}});
  }
  function download(blob,name='comprovante-tutoria.png'){
    const url=URL.createObjectURL(blob);const link=document.createElement('a');
    link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function share(blob){
    const file=new File([blob],'comprovante-tutoria.png',{type:'image/png'});
    if(!navigator.share || !navigator.canShare?.({files:[file]})) return false;
    await navigator.share({files:[file],title:'Comprovante de escolha de tutor'});
    return true;
  }
  return Object.freeze({createImage,download,share,cleanName,formatDate});
});
