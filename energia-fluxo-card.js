class EnergiaFluxoCard extends HTMLElement {
  setConfig(config) { this.config = config || {}; this.periodo = this.periodo || 'mes'; this.offset = this.offset || 0; this.cache = this.cache || {}; this.destaque = this.destaque ?? null; this.aberto = !!this.aberto; }
  set hass(hass) { this._hass = hass; this.render(); }
  getCardSize() { return 12; }
  v(id) { const s = this._hass?.states[id]; return s ? (parseFloat(s.state) || 0) : 0; }
  fmt(n) { return n.toFixed(2).replace('.', ','); }
  intervalo() {
    const agora = new Date(); let ini, fim, rotulo;
    const meses = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
    if (this.periodo === 'dia') {
      ini = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + this.offset);
      fim = new Date(ini); fim.setDate(fim.getDate()+1);
      rotulo = this.offset===0 ? 'hoje' : ini.toLocaleDateString('pt-BR');
    } else if (this.periodo === 'semana') {
      const seg = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
      seg.setDate(seg.getDate() - ((seg.getDay()+6)%7) + this.offset*7);
      ini = seg; fim = new Date(seg); fim.setDate(fim.getDate()+7);
      const fimSem = new Date(ini); fimSem.setDate(fimSem.getDate()+6);
      const dd = d => String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0');
      rotulo = 'semana de ' + dd(ini) + ' a ' + dd(fimSem);
    } else {
      ini = new Date(agora.getFullYear(), agora.getMonth() + this.offset, 1);
      fim = new Date(ini.getFullYear(), ini.getMonth()+1, 1);
      rotulo = this.offset===0 ? 'no mês' : 'em ' + meses[ini.getMonth()] + '/' + ini.getFullYear();
    }
    return {ini, fim, rotulo};
  }
  async buscar() {
    const {ini, fim} = this.intervalo();
    const chave = this.periodo + ':' + this.offset;
    if (this.cache[chave]) return this.cache[chave];
    const ids = ['casa','geladeira','servidor','multimidia','refletor_frente','lampada_sala','lampada_varanda','lampada_cozinha','lampada_quarto','lampada_banheiro','lampada_espelho','lampada_lavanderia','refletor_fundo','iluminacao']
      .map(i => 'sensor.energia_consumo_' + i);
    const res = await this._hass.callWS({
      type: 'recorder/statistics_during_period',
      start_time: ini.toISOString(), end_time: fim.toISOString(),
      statistic_ids: ids, period: this.periodo === 'dia' ? 'hour' : 'day', types: ['change']
    });
    const valores = {};
    for (const id of ids) valores[id] = (res[id] || []).reduce((soma, r) => soma + (r.change || 0), 0);
    this.cache[chave] = valores;
    return valores;
  }
  render() {
    if (!this._hass) return;
    const p = this.periodo;
    const tarifa = this.v('sensor.tarifa_copel') || 1.0315;
    const hist = this.offset !== 0 ? this.cache[this.periodo + ':' + this.offset] : null;
    const val = (item) => hist ? (hist['sensor.energia_consumo_' + item] || 0) : this.v(`sensor.energia_consumo_${item}_${p}`);
    const total = val('casa');
    const lamps = [
      ['refletor_frente','Refletor Frente'],['lampada_sala','Lâmpada Sala'],['lampada_varanda','Lâmpada Varanda'],
      ['lampada_cozinha','Lâmpada Cozinha'],['lampada_quarto','Lâmpada Quarto'],['lampada_banheiro','Lâmpada Banheiro'],
      ['lampada_espelho','Lâmpada Espelho'],['lampada_lavanderia','Lâmpada Lavanderia'],['refletor_fundo','Refletor Fundo']
    ].map(([id,nome]) => ({id, nome, kwh: val(id)}));
    const somaLamps = lamps.reduce((s,l)=>s+l.kwh,0);
    const grupoIlum = val('iluminacao');
    const ilum = grupoIlum >= somaLamps * 0.9 ? grupoIlum : somaLamps;
    const custoSensor = (ids, kwh) => { for (const id of ids) { const c = this.v(id); if (c > 0) return c; } return kwh * tarifa; };
    const custoCasa = this.offset === 0 ? custoSensor([`sensor.energia_consumo_casa_${p}_cost`], total) : total * tarifa;
    const grupos = [
      {nome:'Geladeira', kwh:val('geladeira'), custo:this.offset===0?custoSensor([`sensor.energia_geladeira_energy_${p==='dia'?'daily':p==='semana'?'weekly':'monthly'}_cost`,`sensor.energia_consumo_geladeira_${p}_cost`],val('geladeira')):val('geladeira')*tarifa, cor:'#2E7CD6', claro:'#B9D6F2'},
      {nome:'Servidor', kwh:val('servidor'), custo:this.offset===0?custoSensor([`sensor.energia_servidor_energy_${p==='dia'?'daily':p==='semana'?'weekly':'monthly'}_cost`,`sensor.energia_consumo_servidor_${p}_cost`],val('servidor')):val('servidor')*tarifa, cor:'#1E9E8A', claro:'#B7E4DC'},
      {nome:'Multimídia', kwh:val('multimidia'), custo:this.offset===0?custoSensor([`sensor.energia_multimidia_energy_${p==='dia'?'daily':p==='semana'?'weekly':'monthly'}_cost`,`sensor.energia_consumo_multimidia_${p}_cost`],val('multimidia')):val('multimidia')*tarifa, cor:'#7C5CD6', claro:'#D8CCF5'},
      {nome:'Iluminação', kwh:ilum, custo:this.offset===0?custoSensor([`sensor.energia_iluminacao_energy_${p==='dia'?'daily':p==='semana'?'weekly':'monthly'}_cost`],ilum):ilum*tarifa, cor:'#D99A2B', claro:'#F3DFB2'}
    ];
    const max = Math.max(...grupos.map(g=>g.kwh), 0.01);
    const ys = [46,140,234,328];
    const rotulo = this.intervalo().rotulo;
    let svg = '<svg viewBox="0 0 384 374" style="width:100%;height:auto;display:block"><defs>';
    grupos.forEach((g,i)=>{ svg += `<linearGradient id="efg${i}" x1="0" x2="1"><stop offset="0%" stop-color="${g.cor}" stop-opacity=".55"/><stop offset="55%" stop-color="${g.claro}"/><stop offset="100%" stop-color="${g.claro}" stop-opacity=".35"/></linearGradient>`; });
    svg += '</defs>';
    grupos.forEach((g,i)=>{
      const t = 8 + (g.kwh/max)*30, y = ys[i];
      const op = (this.destaque===null || this.destaque===i) ? 1 : 0.18;
      const d = `M112 187 C 185 187, 195 ${y}, 243 ${y}`;
      svg += `<g opacity="${op}" data-grupo="${i}" style="cursor:pointer"><path d="${d}" fill="none" stroke="url(#efg${i})" stroke-width="${t}" stroke-linecap="round"/>`;
      for (let k=0;k<7;k++) svg += `<circle r="2.6" fill="white" opacity=".95"><animateMotion dur="3s" begin="${k*0.43}s" repeatCount="indefinite" path="${d}"/></circle>`;
      svg += '</g>';
    });
    svg += `<circle cx="66" cy="187" r="54" fill="none" stroke="#7FB2E5" stroke-width="2" stroke-dasharray="3 5"/>
      <circle cx="66" cy="187" r="46" fill="white" stroke="#2E7CD6" stroke-width="3"/>
      <text x="66" y="172" text-anchor="middle" font-size="15" fill="#2E7CD6">⚡</text>
      <text x="66" y="196" text-anchor="middle" font-size="20" font-weight="800" fill="#16283C">${this.fmt(total)}</text>
      <text x="66" y="213" text-anchor="middle" font-size="9" letter-spacing="1" fill="#5A7186">kWh CASA</text>`;
    grupos.forEach((g,i)=>{
      const y = ys[i], pct = total>0 ? Math.round(g.kwh/total*100) : 0;
      const op = (this.destaque===null || this.destaque===i) ? 1 : 0.3;
      const seta = i===3 ? (this.aberto ? ' ⌄' : ' ›') : '';
      svg += `<g opacity="${op}" data-grupo="${i}" style="cursor:pointer">
        <circle cx="266" cy="${y}" r="23" fill="white" stroke="${g.cor}" stroke-width="3"/>
        <text x="266" y="${y+6}" text-anchor="middle" font-size="16" fill="${g.cor}">⚡</text>
        <text x="297" y="${y-10}" font-size="13" font-weight="800" fill="#16283C">${g.nome}${seta}</text>
        <text x="297" y="${y+6}" font-size="11" fill="#5A7186">${this.fmt(g.kwh)} kWh · ${pct}%</text>
        <text x="297" y="${y+21}" font-size="11" font-weight="700" fill="${g.cor}">≈ R$ ${this.fmt(g.custo)}</text></g>`;
    });
    svg += '</svg>';
    const pill = (id,label)=>`<button data-periodo="${id}" style="flex:1;padding:14px;border-radius:16px;letter-spacing:2px;font-weight:700;cursor:pointer;${p===id?'background:linear-gradient(135deg,#3B93E8,#1E6FC4);color:white;border:none;box-shadow:0 6px 14px rgba(30,111,196,.35)':'background:white;color:#5A7186;border:1px solid #CFE3F5'}">${label}</button>`;
    let detalhe = '';
    if (this.aberto) {
      const maxL = Math.max(...lamps.map(l=>l.kwh), 0.01);
      detalhe = `<div style="border:1px solid #CFE3F5;border-radius:16px;padding:14px;margin:10px 0">
        <div style="color:#D99A2B;font-weight:800;margin-bottom:8px">Iluminação · os 9 itens</div>` +
        lamps.map(l=>`<div style="padding:7px 0;border-bottom:1px dashed #E3EDF6">
          <div style="display:flex;justify-content:space-between;font-size:14px"><span>${l.nome}</span><span><b>${this.fmt(l.kwh)}</b> kWh · R$ ${this.fmt(l.kwh*tarifa)}</span></div>
          <div style="height:6px;border-radius:3px;background:#EDF2F7;margin-top:5px"><div style="height:6px;border-radius:3px;width:${Math.max(2,l.kwh/maxL*100)}%;background:linear-gradient(90deg,#D99A2B,#7C5CD6)"></div></div></div>`).join('') +
        `<div style="color:#778;font-size:13px;margin-top:9px">Os 9 itens somam ${this.fmt(ilum)} kWh — ${total>0?Math.round(ilum/total*100):0}% da casa.</div></div>`;
    }
    const agora = [
      ['Geladeira','geladeira','🧊','#2E7CD6'],['Servidor','servidor','🖥️','#1E9E8A'],['Multimídia','multimidia','📺','#7C5CD6'],
      ['Ref. Frente','refletor_frente','💡','#D99A2B'],['Ref. Fundo','refletor_fundo','💡','#D99A2B'],
      ['Sala','lampada_sala','💡','#D99A2B'],['Cozinha','lampada_cozinha','💡','#D99A2B'],['Varanda','lampada_varanda','💡','#D99A2B'],
      ['Lavanderia','lampada_lavanderia','💡','#D99A2B'],['Quarto','lampada_quarto','💡','#D99A2B'],
      ['Banheiro','lampada_banheiro','💡','#D99A2B'],['Espelho','lampada_espelho','💡','#D99A2B']
    ].map(([n,id,ic,cor])=>({n,ic,cor,w:this.v(`sensor.energia_${id}_w`)})).filter(a=>a.w>0);
    const somaW = agora.reduce((s,a)=>s+a.w,0);
    this.innerHTML = `<ha-card style="background:linear-gradient(180deg,#FFFFFF,#F4F9FE);border-radius:18px;padding:16px;box-shadow:0 2px 10px rgba(0,60,110,.08)">
      <div style="letter-spacing:4px;font-size:14px;color:#16283C;font-weight:800"><span style="color:#2E7CD6">⚡</span> ENERGIA EM FLUXO</div>
      <div style="display:flex;align-items:center;gap:8px;font-size:14px;color:#5A7186;margin:5px 0 12px"><button data-nav="-1" style="border:1px solid #CFE3F5;background:white;border-radius:10px;width:30px;height:30px;cursor:pointer;color:#2E7CD6;font-size:16px">‹</button><span style="flex:1">Casa ${rotulo}: <b style="color:#2E7CD6">${this.fmt(total)} kWh</b> · ≈ R$ ${this.fmt(custoCasa)}</span><button data-nav="1" ${this.offset>=0?'disabled':''} style="border:1px solid #CFE3F5;background:white;border-radius:10px;width:30px;height:30px;cursor:pointer;color:#2E7CD6;font-size:16px;${this.offset>=0?'opacity:.35':''}">›</button></div>
      <div style="display:flex;gap:10px;margin-bottom:6px">${pill('dia','DIA')}${pill('semana','SEMANA')}${pill('mes','MÊS')}</div>
      ${svg}
      <div style="font-size:12px;color:#778;margin:4px 0 10px">Toque num grupo para destacar · Iluminação abre os 9 itens</div>
      ${detalhe}
      <div style="border:1px solid #CFE3F5;border-radius:16px;padding:12px"><span style="color:#2E7CD6">●</span> Agora <b style="color:#2E7CD6;font-size:20px">${Math.round(somaW)} W</b>
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px 4px;margin-top:11px">${agora.map(a=>`<div style="text-align:center"><div style="position:relative;width:42px;height:42px;margin:0 auto;border-radius:50%;background:${a.cor}1A;display:flex;align-items:center;justify-content:center;font-size:19px">${a.ic}<span style="position:absolute;top:-5px;right:-9px;background:${a.cor};color:white;border-radius:9px;padding:1px 5px;font-size:9.5px;font-weight:700">${Math.round(a.w)}W</span></div><div style="font-size:10.5px;color:#5A7186;margin-top:4px">${a.n}</div></div>`).join('')}</div></div>
    </ha-card>`;
    this.querySelectorAll('[data-periodo]').forEach(b=>b.onclick=()=>{ this.periodo=b.dataset.periodo; this.offset=0; this.render(); });
    this.querySelectorAll('[data-nav]').forEach(b=>b.onclick=async()=>{ this.offset += Number(b.dataset.nav); if (this.offset>0) this.offset=0; if (this.offset!==0) await this.buscar(); this.render(); });
    this.querySelectorAll('[data-grupo]').forEach(g=>g.onclick=()=>{
      const i = Number(g.dataset.grupo);
      if (i===3) this.aberto = !this.aberto;
      this.destaque = (this.destaque===i && i!==3) ? null : i;
      if (i===3 && !this.aberto) this.destaque = null;
      this.render();
    });
  }
}
if (!customElements.get('energia-fluxo-card')) customElements.define('energia-fluxo-card', EnergiaFluxoCard);
window.customCards = window.customCards || [];
window.customCards.push({type:'energia-fluxo-card', name:'Energia em Fluxo', description:'Fluxo vivo de energia da casa'});
