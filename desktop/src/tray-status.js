const {snapshot}=require('./live-status');
// Black + alpha template: macOS supplies the right foreground for light/dark menus.
// Reuse the existing 44px RailNet mark at 2x; status shapes stay independent.
function bitmap(base,s){
 const scale=2,width=92,height=44,buffer=Buffer.alloc(width*height*4);
 for(let y=0;y<44;y++)for(let x=0;x<44;x++)buffer[(y*width+x)*4+3]=base[(y*44+x)*4+3];
 if(s.record==='idle')return {buffer:Buffer.from(base),width:44,height:44,scaleFactor:2};
 const shape=(test,opacity=1)=>{for(let y=0;y<height;y++)for(let x=44;x<width;x++){
  let count=0;for(const dx of [.25,.75])for(const dy of [.25,.75])if(test((x+dx)/scale,(y+dy)/scale))count++;
  const i=(y*width+x)*4+3;buffer[i]=Math.max(buffer[i],Math.round(255*count/4*opacity));
 }};
 const disk=(cx,cy,r,a=1)=>shape((x,y)=>Math.hypot(x-cx,y-cy)<=r,a);
 const ring=(cx,cy,r,w=1)=>shape((x,y)=>Math.abs(Math.hypot(x-cx,y-cy)-r)<=w/2);
 const rect=(x,y,w,h,a=1)=>shape((px,py)=>px>=x&&px<=x+w&&py>=y&&py<=y+h,a);
 const line=(ax,ay,bx,by,w=1.2)=>shape((x,y)=>{const t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2)));return Math.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay))<=w/2;});
 if(['good','fair','poor'].includes(s.quality)){
  const bars={good:3,fair:2,poor:1}[s.quality];
  [4,8,12].forEach((h,i)=>rect(24+i*4,17-h,2.5,h,i<bars?1:.2));
 }else if(s.quality==='offline'){line(25,7,33,15,1.8);line(33,7,25,15,1.8);}
 else {line(26,7,28,5.5);line(28,5.5,31,5.5);line(31,5.5,32,8);line(32,8,29,11);line(29,11,29,12);disk(29,15.5,.9);}
 ring(41,6,2.6);line(41,2,41,3.4,1);line(41,8.6,41,10,1);line(37,6,38.4,6,1);line(43.6,6,45,6,1);
 if(s.location==='live')disk(41,6,1.1);
 else if(s.location==='missing'||s.location==='mock')line(38.5,8.5,43.5,3.5,1);
 if(s.record==='recording')disk(41,16,3.1);
 else if(s.record==='paused'){rect(38.5,13,1.7,6);rect(41.8,13,1.7,6);}
 else if(s.record==='waiting')ring(41,16,2.7);
 else rect(38.5,13.5,5,5,.4);
 return {buffer,width,height,scaleFactor:scale};
}
class TrayStatus {
 constructor(tray,nativeImage,base){this.tray=tray;this.nativeImage=nativeImage;this.base=base;this.images=new Map();}
 update(input){const s=snapshot(input),key=[s.quality,s.location,s.record].join(':');
  if(key!==this.key){let image=this.images.get(key);if(!image){const {buffer,...opts}=bitmap(this.base,s);image=this.nativeImage.createFromBitmap(buffer,opts);image.setTemplateImage(true);this.images.set(key,image);}this.tray.setImage(image);this.key=key;}
  if(this.tooltip!==s.tooltip){this.tray.setToolTip(s.tooltip);this.tooltip=s.tooltip;}
  return s;
 }
}
module.exports={TrayStatus,bitmap};
