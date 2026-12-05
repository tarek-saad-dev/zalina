// Read-only event QA upstream. Synthetic data is local; live mode forwards GET only.
const http=require('node:http');
const upstream='https://api.zalinaarabianvillage.com';
const origin='http://127.0.0.1:4188';
let mode='missing';
const slug='published-after-build';
const event={availability_state:'booking_open',slug,event_edition_id:10001,name_en:'Unlimited fixture event',name_ar:'فعالية تجريبية غير محدودة',description_en:'Synthetic event',description_ar:'فعالية تجريبية',cover_url:null,gallery:[],currency:'USD',remaining_guest_capacity:null,unlimited:true,public_sales_enabled:true,purchase_enabled:true,date_availability:[],schedule_meta:{event_start_date:'2026-12-31',event_end_date:'2026-12-31',resolved_visit_date:'2026-12-31',is_single_day:true,is_multi_day:false,visit_date_required:false,timezone:'Africa/Cairo'},packages:[{id:6,name_en:'Standard Experience',name_ar:'التجربة العادية',guests_per_package:1,website_price:'300.00',image_url:null,remaining_units:null,max_purchasable_units:null,is_active:true,is_purchasable:true},{id:7,name_en:'VIP Experience',name_ar:'تجربة كبار الزوار',guests_per_package:1,website_price:'500.00',image_url:null,remaining_units:null,max_purchasable_units:null,is_active:true,is_purchasable:true}]};
const announcement={type:'card',title_en:'Unlimited fixture event',title_ar:'فعالية تجريبية غير محدودة',description_en:null,description_ar:null,image_url:null,event_edition_id:event.event_edition_id,edition_slug:slug,landing_path:'/events/'+slug};
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({success:status<400,data}));};
const publicPath=p=>/^\/api\/v1\/events\/(announcement|editions\/[a-zA-Z0-9-]+(?:\/availability)?)$/.test(p)||/^\/media\/assets\/[a-zA-Z0-9-]+(?:\/thumbnail)?$/.test(p);
http.createServer(async(req,res)=>{
  const u=new URL(req.url,origin),p=u.pathname;
  if(p==='/__mode'&&req.method==='POST'){
    const next=u.searchParams.get('value');
    if(!['missing','published','invalid','error','network','live'].includes(next))return send(res,400,null);
    mode=next;return send(res,200,mode);
  }
  // Even a missed browser guard cannot send production booking/payment traffic.
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,null);
  if(mode==='live'&&publicPath(p)&&!u.search){
    try{
      const r=await fetch(upstream+p,{method:req.method,headers:{accept:req.headers.accept||'application/json','accept-language':req.headers['accept-language']||'en'},redirect:'error',signal:AbortSignal.timeout(15000)});
      const type=r.headers.get('content-type')||'application/octet-stream';
      res.writeHead(r.status,{'content-type':type,'cache-control':'no-store'});
      if(type.includes('application/json')){
        // Only adapt trusted public asset URLs to the local read-only relay; preserve all data fields.
        const raw=await r.text();return res.end(raw.split(upstream+'/media/assets/').join(origin+'/media/assets/'));
      }
      return res.end(Buffer.from(await r.arrayBuffer()));
    }catch{if(!res.headersSent)return send(res,502,null);return res.end();}
  }
  if(p==='/api/v1/events/announcement')return send(res,200,mode==='published'?announcement:null);
  if(p==='/api/v1/events/editions/'+slug){
    if(mode==='missing')return send(res,404,null);
    if(mode==='error')return send(res,503,null);
    if(mode==='network')return req.socket.destroy();
    if(mode==='invalid')return send(res,200,{...event,unlimited:false});
    return send(res,200,event);
  }
  if(p==='/api/v1/events/editions/'+slug+'/availability')return send(res,200,{availability_state:'booking_open',remaining_guest_capacity:null,unlimited:true,sales_enabled:true,packages:event.packages.map(({id,remaining_units,max_purchasable_units,is_purchasable})=>({id,remaining_units,max_purchasable_units,is_purchasable}))});
  // Other public catalog requests are intentionally empty; never proxy unknown endpoints.
  if(p.startsWith('/api/v1/')&&!p.startsWith('/api/v1/events/'))return send(res,200,[]);
  return send(res,404,null);
}).listen(4188,'127.0.0.1',()=>console.log('Read-only QA upstream ready'));
