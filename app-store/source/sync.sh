# prints: flash time in the video, beep time in the audio, durations, distinct frame rate
for n in "$@"; do V=raw/$n.mov; A=raw/$n.m4a
F=$(ffmpeg -v error -i $V -t 6 -vf "scale=16:32,format=gray,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - | awk '/pts_time/{split($3,a,":");t=a[2]} /YAVG/{split($1,b,"=");if(b[2]>215){print t;exit}}')
S=$(ffmpeg -v error -i $A -t 6 -af "aresample=48000,bandpass=f=3000:w=200,asetnsamples=240,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - | awk '/pts_time/{split($3,a,":");t=a[2]} /RMS_level/{split($1,b,"=");if(b[2]!="-inf"&&b[2]>-24){print t;exit}}')
echo "$n flash=$F beep=$S vd=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $V) ad=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $A) fr=$(ffprobe -v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0 $V)"; done
