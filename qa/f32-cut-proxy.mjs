import http from 'node:http';
import net from 'node:net';
export async function makeCutProxy(){
 const allowed=new Set(['lalepro-personal.pages.dev:443','dlnvoxuvsrhbpygixhsa.supabase.co:443']);
 let blocked=false, accepted=0, denied=0;
 const sockets=new Set();
 const track=s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));s.on('error',()=>s.destroy());};
 const server=http.createServer((q,r)=>{r.writeHead(403);r.end();});
 server.on('connection',track);
 server.on('connect',(q,c,h)=>{
  if(blocked||!allowed.has(q.url)){denied++;c.destroy();return;}
  accepted++;
  const u=net.connect(443,q.url.slice(0,-4));track(u);
  u.once('connect',()=>{if(blocked){u.destroy();c.destroy();return;}c.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(h.length)u.write(h);c.pipe(u);u.pipe(c);});
  c.on('close',()=>u.destroy());u.on('close',()=>c.destroy());
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {server:'http://127.0.0.1:'+server.address().port,cut(){blocked=true;for(const s of sockets)s.destroy();},restore(){blocked=false;},stats(){return {accepted,denied};},async close(){for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));}};
}
