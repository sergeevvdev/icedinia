'use strict';

const musicThemes={
  workshop:{beat:.53,chords:[[53,57,60,67],[50,53,57,64],[46,53,57,60],[48,55,59,64]],
    lead:[69,null,67,65,60,null,64,67,65,null,62,60,57,60,null,64]},
  flight:{beat:.58,chords:[[45,52,55,59],[41,48,55,60],[48,55,57,64],[43,50,57,62]],
    lead:[64,null,null,67,71,null,69,null,65,null,null,62,69,null,67,null]},
  finale:{beat:.43,chords:[[55,62,67,71],[52,59,64,67],[48,55,60,64],[50,57,62,69]],
    lead:[74,76,79,null,81,79,76,null,74,72,76,null,81,null,83,86]},
};

function createMusicDirector(context) {
  const panel=context.createGain();
  panel.gain.value=0;
  panel.connect(context.destination);
  let clip=null, timer=null, track=null;
  function tone(note,time,length,loudness,kind) {
    const oscillator=context.createOscillator(), envelope=context.createGain();
    oscillator.type=kind;
    oscillator.frequency.value=440*2**((note-69)/12);
    envelope.gain.setValueAtTime(0,time);
    envelope.gain.linearRampToValueAtTime(loudness,time+.032);
    envelope.gain.exponentialRampToValueAtTime(.0001,time+length);
    oscillator.connect(envelope);
    envelope.connect(clip.channel);
    oscillator.start(time);
    oscillator.stop(time+length+.03);
  }
  function schedule() {
    if(!clip||context.state!=='running') return;
    if(clip.next<context.currentTime) clip.next=context.currentTime+.05;
    const {beat,chords,lead}=musicThemes[track];
    while(clip.next<context.currentTime+.29) {
      const chord=chords[Math.floor(clip.index/4)%chords.length];
      if(clip.index%4===0) chord.forEach(note=>tone(note,clip.next,beat*4.3,.055,'sine'));
      const note=lead[clip.index%lead.length];
      if(note) tone(note,clip.next,beat*.97,.12,'triangle');
      if(clip.index%2===1) tone(chord[(clip.index/2|0)%4]+12,clip.next+.045,beat*.73,.065,'sine');
      clip.index++;
      clip.next+=beat;
    }
  }
  return (scene,volume)=>{
    const time=context.currentTime;
    panel.gain.setTargetAtTime(volume,time,.15);
    if(track===scene) return;
    if(clip) {
      const faded=clip.channel;
      faded.gain.setTargetAtTime(0,time,.14);
      setTimeout(()=>faded.disconnect(),850);
    }
    clearInterval(timer);
    track=scene;
    clip=null;
    if(!scene) return;
    const channel=context.createGain();
    channel.gain.setValueAtTime(0,time);
    channel.gain.setTargetAtTime(1,time,.23);
    channel.connect(panel);
    clip={index:0,next:time+.07,channel};
    schedule();
    timer=setInterval(schedule,130);
  };
}
