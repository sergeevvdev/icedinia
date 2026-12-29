'use strict';

const musicThemes={
  workshop:{bpm:122,drums:.86,bars:[
    {chord:[41,57,60,62],lead:[72,null,69,67,null,74,72,null]},
    {chord:[38,57,60,65],lead:[69,65,null,72,74,null,76,74]},
    {chord:[46,58,62,65],lead:[77,null,74,70,null,69,65,67]},
    {chord:[48,55,62,64],lead:[72,76,79,null,74,null,67,69]},
    {chord:[45,55,60,64],lead:[76,72,null,67,72,74,null,76]},
    {chord:[46,57,62,65],lead:[77,null,81,77,null,74,70,null]},
    {chord:[43,58,62,65],lead:[74,70,null,67,null,72,70,69]},
    {chord:[48,55,58,62],lead:[67,null,74,72,70,null,67,null]},
  ]},
  countdown:{bpm:120,drums:.55,bars:[
    {chord:[48,55,60,64],lead:[null,64,67,null,69,72,null,76]},
    {chord:[43,55,59,62],lead:[74,null,79,76,79,null,83,81]},
  ]},
  flight:{bpm:132,drums:1,bars:[
    {chord:[48,55,60,64],lead:[76,72,null,79,76,74,null,72]},
    {chord:[45,57,60,64],lead:[81,null,76,72,null,74,76,79]},
    {chord:[41,57,60,65],lead:[77,72,null,69,72,null,77,76]},
    {chord:[43,55,59,62],lead:[74,null,79,83,81,null,76,74]},
    {chord:[52,55,59,64],lead:[79,76,null,71,76,74,79,null]},
    {chord:[41,57,60,64],lead:[77,null,81,84,81,79,null,77]},
    {chord:[50,57,60,65],lead:[74,77,81,null,84,81,77,null]},
    {chord:[43,55,60,62],lead:[79,74,null,72,74,null,71,74]},
  ]},
  finale:{bpm:140,drums:1,bars:[
    {chord:[50,57,62,66],lead:[81,78,74,null,83,81,null,78]},
    {chord:[47,57,62,66],lead:[86,null,83,78,81,null,83,81]},
    {chord:[43,55,59,62],lead:[79,83,null,76,79,74,null,71]},
    {chord:[45,57,61,64],lead:[81,76,85,null,83,81,76,null]},
    {chord:[54,57,61,66],lead:[78,81,null,85,81,78,null,73]},
    {chord:[43,57,59,62],lead:[83,null,86,79,83,81,null,79]},
    {chord:[52,55,59,62],lead:[76,79,83,null,86,83,79,null]},
    {chord:[45,55,61,64],lead:[81,76,79,85,null,83,81,null]},
  ]},
};

function createMusicDirector(context) {
  const panel=context.createGain();
  panel.gain.value=0;
  panel.connect(context.destination);
  const noise=context.createBuffer(1,Math.ceil(context.sampleRate*.16),context.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;

  let clip=null, timer=null, track=null;
  function envelope(source,time,length,loudness) {
    const gain=context.createGain();
    gain.gain.setValueAtTime(.0001,time);
    gain.gain.exponentialRampToValueAtTime(loudness,time+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,time+length);
    source.connect(gain);
    gain.connect(clip.channel);
  }
  function tone(note,time,length,loudness,kind) {
    const oscillator=context.createOscillator();
    oscillator.type=kind;
    oscillator.frequency.value=440*2**((note-69)/12);
    envelope(oscillator,time,length,loudness);
    oscillator.start(time);
    oscillator.stop(time+length+.016);
  }
  function kick(time,loudness) {
    const oscillator=context.createOscillator();
    oscillator.frequency.setValueAtTime(152,time);
    oscillator.frequency.exponentialRampToValueAtTime(53,time+.055);
    envelope(oscillator,time,.18,loudness);
    oscillator.start(time);
    oscillator.stop(time+.19);
  }
  function percussion(time,length,loudness,type,frequency) {
    const source=context.createBufferSource(), filter=context.createBiquadFilter();
    source.buffer=noise;
    filter.type=type;
    filter.frequency.value=frequency;
    filter.Q.value=.7;
    source.connect(filter);
    envelope(filter,time,length,loudness);
    source.start(time);
    source.stop(time+length+.012);
  }
  function schedule() {
    if(!clip||context.state!=='running') return;
    const now=context.currentTime;
    if(clip.next<now) clip.next=now+.04;
    const {bpm,drums,bars}=musicThemes[track], beat=60/bpm;
    while(clip.next<now+.24) {
      const {chord,lead}=bars[Math.floor(clip.index/8)%bars.length];
      const step=clip.index%8, offbeat=step%2===1;
      const time=clip.next+(offbeat?beat*.035:0), [root,...voicing]=chord;
      if(offbeat) {
        percussion(time,.07,.045*drums,'highpass',6400);
        if(step!==5) for(const note of voicing) tone(note,time,beat*.44,.040,'triangle');
        tone(root+(step===3?7:step===7?12:0),time,beat*.42,.095,'triangle');
      } else {
        kick(time,(step%4?.132:.178)*drums);
        if(step===0||step===4) tone(root,time+.02,beat*.76,.108,'triangle');
        else {
          percussion(time,.103,.155*drums,'bandpass',1530);
          percussion(time+.018,.050,.073*drums,'bandpass',2180);
        }
      }
      const note=lead[step];
      if(note) {
        tone(note,time+.012,beat*.61,.128,'triangle');
        tone(note+12,time+.012,beat*.31,.029,'sine');
      }
      clip.index++;
      clip.next+=beat*.5;
    }
  }
  return (scene,volume)=>{
    const time=context.currentTime;
    panel.gain.setTargetAtTime(volume,time,.10);
    if(!volume) scene=null;
    if(track===scene) return;
    if(clip) {
      const faded=clip.channel;
      faded.gain.setTargetAtTime(0,time,.09);
      setTimeout(()=>faded.disconnect(),550);
    }
    clearInterval(timer);
    track=scene;
    clip=null;
    if(!scene) return;
    const channel=context.createGain();
    channel.gain.setValueAtTime(0,time);
    channel.gain.setTargetAtTime(1,time,.12);
    channel.connect(panel);
    clip={index:0,next:time+.045,channel};
    schedule();
    timer=setInterval(schedule,90);
  };
}
