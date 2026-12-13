(()=>{
 const row=document.querySelector('.swap-network-list');if(!row)return;
 let drag=null;
 row.querySelectorAll('img').forEach(img=>{img.draggable=false;});
 row.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='mouse'||event.button!==0||!event.isPrimary)return;
  drag={id:event.pointerId,x:event.clientX,left:row.scrollLeft};
  row.setPointerCapture(event.pointerId);row.classList.add('is-dragging');event.preventDefault();
 });
 row.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  row.scrollLeft=drag.left+drag.x-event.clientX;event.preventDefault();
 });
 function finish(event){if(!drag||drag.id!==event.pointerId)return;drag=null;row.classList.remove('is-dragging');if(row.hasPointerCapture(event.pointerId))row.releasePointerCapture(event.pointerId);}
 row.addEventListener('pointerup',finish);row.addEventListener('pointercancel',finish);
 row.addEventListener('lostpointercapture',()=>{drag=null;row.classList.remove('is-dragging');});
 row.addEventListener('keydown',event=>{if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;event.preventDefault();row.scrollBy({left:event.key==='ArrowRight'?150:-150,behavior:'smooth'});});
})();
