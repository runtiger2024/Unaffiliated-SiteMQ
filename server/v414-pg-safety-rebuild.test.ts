import { describe, expect, it } from 'vitest';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
describe.runIf(process.env.V414_LOCAL_PG_TEST==='1')('V414 PGmode exact network gate',()=>{
  it('has only explicit local URL, no inherited production credential',()=>{expect(process.env.V414_TEST_DATABASE_URL).toBe('postgresql://v414_qa@127.0.0.1:55414/v414_rebuild');for(const key of ['DATABASE_URL','DRIZZLE_DATABASE_URL','PGHOST','JWT_SECRET','GH_TOKEN','GITHUB_TOKEN','EXPO_TOKEN'])expect(process.env[key]).toBeUndefined();});
  for(const [name,fn]of Object.entries({wrongPort:()=>new net.Socket().connect({host:'127.0.0.1',port:5432}),wrongHost:()=>new net.Socket().connect({host:'127.0.0.2',port:55414}),externalHost:()=>new net.Socket().connect({host:'example.invalid',port:55414}),wrongPortForm:()=>new net.Socket().connect(5432,'127.0.0.1'),tls:()=>tls.connect(55414,'127.0.0.1'),dns:()=>dns.lookup('example.invalid',()=>{}),http:()=>http.get('http://127.0.0.1:55414'),https:()=>https.get('https://example.invalid'),secret:()=>readFileSync('/synthetic/.env')}))it(`blocks ${name}`,()=>{expect(fn).toThrow(/V414_TEST_(NETWORK|SECRET_FILE_READ)_FORBIDDEN/);});
  it('permits only the expected real PG17 instance',async()=>{const c=new Client({connectionString:process.env.V414_TEST_DATABASE_URL});await c.connect();try{const r=await c.query('SELECT current_database() AS db,version() AS v,host(inet_server_addr()) AS h,inet_server_port() AS p');expect(r.rows[0]).toMatchObject({db:'v414_rebuild',h:'127.0.0.1',p:55414});expect(r.rows[0].v).toContain('PostgreSQL 17.9');}finally{await c.end();}});
});
