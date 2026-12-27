export const models={D2:'R2-D2',Q5:'R2-Q5',BB:'BB-8',GB:'BB-9E'}
export const isR2=model=>model==='D2'||model==='Q5'
const depotPhotos={'Depot-RC':'Droid Depot R / C','Depot-BB':'Droid Depot BB'}
export function photo(model) {
  const file=model==='D2'?'D2-full':model
  return '<img class="photo pic'+model+'" src="photos/'+file+'.png" alt="'+(models[model]||depotPhotos[model])+'" draggable="false">'
}
export const bb9={
  0:'Alarm',1:'No',2:'Scan sweep',3:'Scared',4:'Yes',5:'Affirmative',6:'Agitated',7:'Angry',
  8:'Content',9:'Excited',10:'Fiery',11:'Greetings',12:'Nervous',13:'Retreat',14:'Sleep',15:'Surprised',16:'Understood',17:'Hit',
  18:'Movie angry',19:'Anxious',20:'Bow',21:'Concern',22:'Curious',23:'Double take',24:'Movie excited',25:'Movie fiery',26:'Happy',
  27:'Jittery',28:'Laugh',29:'Long shake',30:'Movie no',31:'Ominous',32:'Relieved',33:'Sad',34:'Movie scared',
  35:'Shake',36:'Movie surprised',37:'Taunting',38:'Whisper',39:'Yelling',40:'Yoohoo',41:'Frustrated',
  42:'Idle 1',43:'Idle 2',44:'Idle 3',45:'Eye 1',46:'Eye 2',47:'Eye 3',48:'Eye 4'
}
export const toGB={7:0,8:7,9:11,10:6,11:5,12:9,13:2,15:28,16:1,17:3,18:10,19:16,21:4,22:2,24:15,25:42,26:43,27:44,31:18,32:19,33:20,34:12,35:22,36:23,37:24,38:25,39:41,40:26,41:27,42:28,43:29,44:30,45:31,46:32,47:33,48:34,49:35,50:36,51:37,52:38,53:39,54:40}
