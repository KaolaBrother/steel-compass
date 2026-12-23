function line(id, who, face, text, cue = null) {
  return Object.freeze({ id, who, face, text, ...(cue === null ? {} : { cue }) });
}

function stage(open, radio, close) {
  return Object.freeze({ open: Object.freeze(open), radio: Object.freeze(radio), close: Object.freeze(close) });
}

export const PROLOGUE = Object.freeze([
  line("prologue-1", "lan", "calm", "大陆上有五座灯塔。夜里只要看得见光，就知道家在哪边。"),
  line("prologue-2", "lan", "grave", "昨天夜里，五座灯塔一座接一座地灭了。"),
  line("prologue-3", "lan", "grave", "动手的是铁冠军团。他们说，没有光，就不会再有战争。"),
  line("prologue-4", "lan", "calm", "我叫沈岚，是守塔的人。现在，电台里只剩我一个声音。"),
  line("prologue-5", "lan", "warm", "……等等，有一辆坦克还在动。呼号「罗盘」，听得到吗？"),
]);

export const EPILOGUE = Object.freeze([
  line("epilogue-1", "lan", "warm", "那天晚上，有四十七条船靠了岸。"),
  line("epilogue-2", "lan", "calm", "顾老师在码头上站了很久。没有人赶他走。"),
  line("epilogue-3", "lan", "calm", "后来有人问我，灯塔守则改了没有。"),
  line("epilogue-4", "lan", "calm", "第一条还是那句：先点灯，再问来的是谁。"),
  line("epilogue-5", "lan", "warm", "我只在后面加了一句：灯亮以后，要有人守着。"),
  line("epilogue-6", "lan", "warm", "罗盘，听得到吗？……好。那我们回家。"),
]);

export const CHAPTER_LINES = Object.freeze({
  "old-town": line("chapter-old-town", "lan", "calm", "第一座灯塔在老城。它照着的，是集市和回家的路。"),
  desert: line("chapter-desert", "lan", "calm", "第二座灯塔在沙漠尽头。风沙大的时候，商队全靠它找水。"),
  river: line("chapter-river", "lan", "calm", "第三座灯塔在河心。没有它，摆渡的人夜里不敢开船。"),
  citadel: line("chapter-citadel", "lan", "calm", "第四座灯塔在铁城里。铁冠把它改成了瞭望塔，光只照自己人。"),
  siege: line("chapter-siege", "lan", "calm", "最后一座灯塔在海边。白桦城的人，当年就是从那里出的海。"),
});

export const STAGE_LINES = Object.freeze({
  "stage-01": stage(
    [
      line("stage-01-open-1", "lan", "calm", "罗盘，我是灯塔。你的连队失散了，我看得到的，只剩你一辆车。"),
      line("stage-01-open-2", "lan", "grave", "老城的信标还亮着，就在你身后。它一灭，城里的人就找不到路了。"),
      line("stage-01-open-3", "wei", "easy", "别怕啊孩子！我姓魏，修车的。车打坏了，开回来我给你敲好！"),
    ],
    [
      line("stage-01-radio-1", "lan", "calm", "他们从前面的街口来。打完就退回喷泉这边，别追远了。", "start"),
      line("stage-01-radio-2", "wei", "easy", "瞧见那座钟楼没有？墙脚都酥了，来两炮就倒。", "start+25"),
      line("stage-01-radio-3", "lan", "grave", "重型坦克，是带队的。绕到侧面打。", "phase-2"),
    ],
    [
      line("stage-01-close-1", "wei", "proud", "嘿，漂亮！你那门炮我认得，还是我二十年前装的。"),
      line("stage-01-close-2", "lan", "warm", "信标还亮着。罗盘，谢谢你。我们去找其他人。"),
    ],
  ),
  "stage-02": stage(
    [
      line("stage-02-open-1", "lan", "calm", "弯街里还困着一支车队，车上是修灯塔用的镜片。"),
      line("stage-02-open-2", "wei", "easy", "镜片金贵得很，磕一下都不行。你走前头，替它们挨着点。"),
      line("stage-02-open-3", "lan", "calm", "送到以后上天台。整条街都在你炮口底下。"),
    ],
    [
      line("stage-02-radio-1", "wei", "worried", "慢点儿开，车队跟不上你！", "start"),
      line("stage-02-radio-2", "lan", "calm", "镜片到了。上天台，别让他们站上来。", "phase-2"),
      line("stage-02-radio-3", "lan", "warm", "再坚持一会儿。他们开始怕这条街了。", "phase-2+25"),
    ],
    [
      line("stage-02-close-1", "wei", "proud", "这些镜片，够修好一座灯塔了。"),
      line("stage-02-close-2", "lan", "grave", "罗盘，我收到一个很弱的呼叫，从南门货场来的。呼号「麻雀」。"),
    ],
  ),
  "south-gate": stage(
    [
      line("south-gate-open-1", "man", "worried", "有人吗？我是麻雀！我的车卡在货场里了，外面全是铁冠的人！"),
      line("south-gate-open-2", "lan", "calm", "麻雀，省着点电。罗盘马上到。"),
      line("south-gate-open-3", "man", "grin", "罗盘？就是一辆车守住集市的那个？快来，我请你吃饭！"),
    ],
    [
      line("south-gate-radio-1", "lan", "calm", "先清掉她身边的敌人，再靠过去。", "start"),
      line("south-gate-radio-2", "man", "grin", "出来啦！我跟着你，你打哪辆我就打哪辆！", "captive-freed"),
      line("south-gate-radio-3", "lan", "grave", "他们发现她跑了，正往信标这边追。守住它。", "phase-2"),
      line("south-gate-radio-4", "man", "fierce", "那辆不开炮的是指挥车！它一没，别的车都傻了。", "command-destroyed"),
    ],
    [
      line("south-gate-close-1", "man", "grin", "我数过了，你一共打了……好多辆。我数乱了。"),
      line("south-gate-close-2", "lan", "warm", "欢迎归队，麻雀。"),
      line("south-gate-close-3", "man", "worried", "灯塔，我趴在货场那会儿听见他们说，铁冠要用铁路运一个大家伙进城。"),
    ],
  ),
  "twin-towers": stage(
    [
      line("twin-towers-open-1", "lan", "calm", "城里的守军看见了信标，都出来了。双塔大街，两条路，有我们的人。"),
      line("twin-towers-open-2", "wei", "proud", "兵营是我搭的，坦克修好一辆送一辆！"),
      line("twin-towers-open-3", "lan", "calm", "铁冠也一样。先占住路中间的据点，他们的兵营才打得动。"),
    ],
    [
      line("twin-towers-radio-1", "man", "fierce", "两条路都要人！你挑一条，另一条交给他们！", "start"),
      line("twin-towers-radio-2", "lan", "calm", "据点是我们的了。往前推，打他们的兵营。", "outpost-won"),
      line("twin-towers-radio-3", "wei", "proud", "兵营塌啦！现在指挥部也打得动了！", "barracks-won"),
      line("twin-towers-radio-4", "lan", "grave", "我们丢了一座兵营。回来守一下。", "barracks-lost"),
    ],
    [
      line("twin-towers-close-1", "lan", "warm", "双塔大街通了。好久没听见这条街上有人欢呼了。"),
      line("twin-towers-close-2", "man", "worried", "先别欢呼。你们听……铁轨在响。"),
    ],
  ),
  "ring-line": stage(
    [
      line("ring-line-open-1", "wei", "worried", "是装甲列车。这玩意儿一圈一圈绕着城跑，见什么撞什么。"),
      line("ring-line-open-2", "lan", "calm", "它离不开铁轨。先抢下两个道岔，我们来决定它往哪儿走。"),
      line("ring-line-open-3", "gu", "gentle", "守塔的是沈岚吧。好久不见。"),
      line("ring-line-open-4", "lan", "grave", "……顾老师。"),
    ],
    [
      line("ring-line-radio-1", "gu", "gentle", "孩子，把灯关了，你们都能活。这趟车，我不想开到底。", "boss"),
      line("ring-line-radio-2", "wei", "proud", "它进死路了！锅炉露出来了，打！", "weak"),
      line("ring-line-radio-3", "man", "worried", "掉了一节！可它跑得更快了，别站在铁轨上！", "car-destroyed"),
    ],
    [
      line("ring-line-close-1", "lan", "warm", "第一座灯塔，重新点亮。"),
      line("ring-line-close-2", "man", "worried", "灯塔，那个人……你认识？"),
      line("ring-line-close-3", "lan", "grave", "他教会我点灯。也是他，灭了五座灯。"),
    ],
  ),
  "stage-03": stage(
    [
      line("stage-03-open-1", "lan", "calm", "山口架着三座碉堡，正面的钢板打不穿。"),
      line("stage-03-open-2", "wei", "easy", "正面打不穿，后头总得留个门吧？绕过去，或者让炮弹在墙上弹一下。"),
      line("stage-03-open-3", "man", "grin", "弹一下？老魏，你当这是打台球啊？"),
      line("stage-03-open-4", "wei", "proud", "对了，我给你攒了个小玩意儿，往地上一放，自己会开炮。别弄丢了啊。"),
    ],
    [
      line("stage-03-radio-1", "man", "fierce", "碉堡转头很慢！趁它瞄别处，绕过去！", "start"),
      line("stage-03-radio-2", "wei", "proud", "开了一个口子！接着来！", "half"),
      line("stage-03-radio-3", "lan", "grave", "他们要把山口抢回去。信标不能丢。", "phase-2"),
    ],
    [
      line("stage-03-close-1", "lan", "calm", "山口是我们的了。前面就是白盐湖。"),
      line("stage-03-close-2", "wei", "worried", "白盐湖……我年轻时在那儿迷过路。走了两天，又走回了自己的车辙。"),
    ],
  ),
  "salt-lake": stage(
    [
      line("salt-lake-open-1", "man", "grin", "哇，一眼能望到天边！"),
      line("salt-lake-open-2", "lan", "calm", "铁冠的油车要从湖上过。没有油，他们在沙漠里就是一堆铁。"),
      line("salt-lake-open-3", "lan", "calm", "尽量别放跑。"),
    ],
    [
      line("salt-lake-radio-1", "man", "fierce", "车队来了！它们不开炮，可也不停！", "start+5"),
      line("salt-lake-radio-2", "lan", "grave", "跑了一辆。下一辆别放过。", "truck-escaped"),
      line("salt-lake-radio-3", "wei", "worried", "起沙了！看不见就听发动机！", "storm"),
      line("salt-lake-radio-4", "lan", "calm", "押车的头目躲进盐丘了。找到他。", "phase-2"),
    ],
    [
      line("salt-lake-close-1", "wei", "proud", "省下来的油，够咱们跑到海边！"),
      line("salt-lake-close-2", "lan", "calm", "有个营地还在抵抗。守营地的，只剩一辆坦克。"),
      line("salt-lake-close-3", "man", "grin", "一辆？跟咱们当初一样嘛。"),
    ],
  ),
  oasis: stage(
    [
      line("oasis-open-1", "batu", "calm", "我是铁砧。水井在我身后，我不走。"),
      line("oasis-open-2", "lan", "calm", "铁砧，还能撑多久？"),
      line("oasis-open-3", "batu", "calm", "弹打完了，就用车顶着。"),
    ],
    [
      line("oasis-radio-1", "man", "worried", "他身边全是敌人！快！", "start"),
      line("oasis-radio-2", "batu", "smile", "多谢。现在换我站你前面。", "captive-freed"),
      line("oasis-radio-3", "lan", "calm", "水井是整片沙漠的命。守住它们。", "phase-2"),
      line("oasis-radio-4", "batu", "fierce", "我的连队埋在这儿。谁也别想踩过去。", "phase-2+25"),
    ],
    [
      line("oasis-close-1", "batu", "calm", "营地里原来有十一户人家。他们说，灯塔亮了，就搬回来。"),
      line("oasis-close-2", "wei", "easy", "你这车，履带都快磨没了。来，我给你换一副。"),
      line("oasis-close-3", "batu", "smile", "……能不能先吃饭？"),
    ],
  ),
  "twin-gorge": stage(
    [
      line("twin-gorge-open-1", "lan", "calm", "两条峡谷，中间一块高地。站上去，两边都打得到。"),
      line("twin-gorge-open-2", "batu", "calm", "一条宽，一条弯。宽的那条，给我。"),
      line("twin-gorge-open-3", "man", "grin", "那弯的归我！"),
    ],
    [
      line("twin-gorge-radio-1", "lan", "calm", "高地上没有掩护，打几炮就下来。", "start"),
      line("twin-gorge-radio-2", "man", "fierce", "那辆长车肚子里有坦克！趁它还没开门，打！", "transport"),
      line("twin-gorge-radio-3", "batu", "smile", "兵营没了。往前。", "barracks-won"),
      line("twin-gorge-radio-4", "lan", "grave", "后面的兵营丢了一座。回来看看。", "barracks-lost"),
    ],
    [
      line("twin-gorge-close-1", "gu", "gentle", "沈岚，你还记得灯塔守则的第一条吗？"),
      line("twin-gorge-close-2", "lan", "grave", "「先点灯，再问来的是谁。」"),
      line("twin-gorge-close-3", "gu", "grave", "就是这一条，害死了我全城的人。"),
    ],
  ),
  "stage-04": stage(
    [
      line("stage-04-open-1", "lan", "grave", "过了这座桥，就是第二座灯塔。桥头守卫在等你。"),
      line("stage-04-open-2", "batu", "calm", "它冲起来像头牛。牛撞了墙，也会晕。"),
    ],
    [
      line("stage-04-radio-1", "lan", "calm", "先占住桥头和渡口。", "start"),
      line("stage-04-radio-2", "wei", "worried", "来了来了！正面太厚，打它后头的散热口！", "boss"),
      line("stage-04-radio-3", "batu", "fierce", "它撞晕了！打！", "stunned"),
    ],
    [
      line("stage-04-close-1", "lan", "warm", "第二座灯塔，点亮了。"),
      line("stage-04-close-2", "batu", "smile", "营地那边看得见。他们在往回搬了。"),
      line("stage-04-close-3", "wei", "easy", "行了行了，别都盯着我看。沙子进眼睛了。"),
    ],
  ),
  "stage-05": stage(
    [
      line("stage-05-open-1", "lan", "calm", "星堡外面是一圈深水。正面的堤道，全在炮口底下。"),
      line("stage-05-open-2", "wei", "easy", "有水就有闸。闸口那个大轮子看见没？打它一下。"),
    ],
    [
      line("stage-05-radio-1", "man", "fierce", "别走堤道！全是炮！", "start"),
      line("stage-05-radio-2", "wei", "proud", "水放了！从河底走，墙根底下打不着你！", "sluice"),
      line("stage-05-radio-3", "lan", "calm", "炮台哑了。占住内堡，别让他们回来。", "phase-2"),
    ],
    [
      line("stage-05-close-1", "man", "worried", "你们看这张图……铁冠在雾里造什么东西，画得像个马蜂窝。"),
      line("stage-05-close-2", "lan", "grave", "图上有签名。许望，工程师。"),
    ],
  ),
  "stage-06": stage(
    [
      line("stage-06-open-1", "lan", "calm", "车队要连夜穿过林子。里面有一辆会隐身的坦克，我们叫它幽轨。"),
      line("stage-06-open-2", "man", "worried", "看不见它的时候，就看地上的履带印。"),
    ],
    [
      line("stage-06-radio-1", "batu", "calm", "我不怕它打我。我怕它打车队。", "start"),
      line("stage-06-radio-2", "lan", "grave", "车队过去了。现在，轮到我们找它。", "phase-2"),
      line("stage-06-radio-3", "man", "fierce", "它露出来了！快打！", "ghost"),
    ],
    [
      line("stage-06-close-1", "man", "grin", "原来幽灵也怕罗盘。"),
      line("stage-06-close-2", "xu", "tense", "……有人在听吗？我叫许望。我在老水坝。"),
      line("stage-06-close-3", "xu", "tense", "我不想再给他们造东西了。"),
    ],
  ),
  "old-dam": stage(
    [
      line("old-dam-open-1", "man", "fierce", "他给铁冠画图纸的！凭什么救他？"),
      line("old-dam-open-2", "lan", "calm", "他喊了救命。先点灯，再问来的是谁。"),
      line("old-dam-open-3", "wei", "easy", "人先带走，账回头再算。"),
      line("old-dam-open-4", "yan", "calm", "雨燕呼叫罗盘。我开救援直升机，看见你们点的灯，就跟来了。"),
    ],
    [
      line("old-dam-radio-1", "xu", "tense", "他们在砸我的舱门……快一点！", "start"),
      line("old-dam-radio-2", "xu", "resolve", "谢谢。下面那条路，马上有车队经过。我知道怎么拦。", "captive-freed"),
      line("old-dam-radio-3", "xu", "resolve", "水闸是我修的。你开闸，路就没了。", "phase-2"),
      line("old-dam-radio-4", "wei", "proud", "好家伙，整条路都淹了！", "sluice"),
      line("old-dam-radio-5", "yan", "bright", "天上那架归我。你们只管看路！", "copter"),
    ],
    [
      line("old-dam-close-1", "xu", "tense", "雾湖里那台机器叫「蜂巢」。是我设计的。"),
      line("old-dam-close-2", "xu", "resolve", "所以，得由我告诉你们怎么拆。"),
      line("old-dam-close-3", "man", "grin", "……行吧。但吃饭的时候，你坐远点。"),
    ],
  ),
  "three-ways": stage(
    [
      line("three-ways-open-1", "lan", "calm", "三条路进雾湖。雾里看不清，就认据点上的旗子。"),
      line("three-ways-open-2", "xu", "resolve", "中间那条最短，他们的人也最多。"),
      line("three-ways-open-3", "batu", "calm", "短的路，我走。"),
    ],
    [
      line("three-ways-radio-1", "man", "grin", "林子里有小路能串过去，别在一条路上耗着！", "start"),
      line("three-ways-radio-2", "lan", "warm", "旗子升起来了。雾里的人都看得见。", "outpost-won"),
      line("three-ways-radio-3", "wei", "proud", "又塌一座！", "barracks-won"),
      line("three-ways-radio-4", "lan", "grave", "他们从雾里摸到我们的兵营了！", "barracks-lost"),
    ],
    [
      line("three-ways-close-1", "xu", "tense", "前面就是雾湖。蜂巢放飞机的时候，要先打开舱门。"),
      line("three-ways-close-2", "xu", "resolve", "只有那几秒，打得进去。"),
    ],
  ),
  "mist-lake": stage(
    [
      line("mist-lake-open-1", "gu", "gentle", "许望，你画的图，是我见过最好的。"),
      line("mist-lake-open-2", "xu", "tense", "你跟我说，那是用来运粮食的。"),
      line("mist-lake-open-3", "gu", "grave", "等谁也看不见谁，粮食就能平安运到了。"),
    ],
    [
      line("mist-lake-radio-1", "lan", "calm", "它在湖里，你够不着。守住登陆口，等它上岸。", "boss"),
      line("mist-lake-radio-2", "man", "worried", "天上！全是小飞机，冲着你来的！", "swarm"),
      line("mist-lake-radio-3", "xu", "resolve", "舱门开了！往里面打！", "weak"),
      line("mist-lake-radio-4", "xu", "tense", "机群散得越快，它的门关得越慢！", "boss-half"),
    ],
    [
      line("mist-lake-close-1", "xu", "resolve", "沉下去了。我好像……能睡着觉了。"),
      line("mist-lake-close-4", "yan", "bright", "天上也干净了。"),
      line("mist-lake-close-2", "lan", "warm", "第三座灯塔，点亮了。"),
      line("mist-lake-close-3", "lan", "grave", "罗盘，还有件事，我早该告诉你们。"),
    ],
  ),
  "stage-08": stage(
    [
      line("stage-08-open-1", "lan", "grave", "十年前，白桦城被炸平的那天夜里，灯塔上值班的人是我。"),
      line("stage-08-open-2", "lan", "grave", "飞机是跟着我的灯，找到那座城的。顾老师的家，就在城里。"),
      line("stage-08-open-3", "batu", "calm", "灯是你点的。炸弹不是你扔的。"),
    ],
    [
      line("stage-08-radio-1", "lan", "calm", "……先说眼前的。三个继电器，占住它们，铸造厂就停工。", "start"),
      line("stage-08-radio-2", "ye", "cold", "这里是元帅。你们弄坏了我的生产线。", "phase-2"),
      line("stage-08-radio-3", "wei", "worried", "那两辆互相护着后背！想法子把它们分开！", "phase-2+10"),
    ],
    [
      line("stage-08-close-1", "ye", "cold", "一辆车，打到了我门口。很久没有人走到这里了。"),
      line("stage-08-close-2", "man", "fierce", "你谁啊？"),
      line("stage-08-close-3", "ye", "cold", "叶寒。城门口见。"),
    ],
  ),
  "rail-yard": stage(
    [
      line("rail-yard-open-1", "xu", "resolve", "这是铁冠的编组站。往前线送的东西，都从这儿发车。"),
      line("rail-yard-open-2", "wei", "worried", "铁轨上的车可不会躲你。过道口，先看两边！"),
    ],
    [
      line("rail-yard-radio-1", "lan", "calm", "先截住往外运的卡车。", "start"),
      line("rail-yard-radio-2", "wei", "worried", "火车来了！离铁轨远点！", "train"),
      line("rail-yard-radio-3", "lan", "calm", "现在拆他们的装车台。", "phase-2"),
      line("rail-yard-radio-4", "man", "grin", "再拆一座，他们明天就得走路上班！", "half-2"),
    ],
    [
      line("rail-yard-close-1", "wei", "easy", "我年轻时在这种地方干过。那时候，车上拉的是西瓜。"),
      line("rail-yard-close-2", "man", "grin", "老魏，你怎么哪儿都干过？"),
      line("rail-yard-close-3", "wei", "proud", "活得久嘛！"),
    ],
  ),
  "outer-wall": stage(
    [
      line("outer-wall-open-1", "lan", "calm", "外城墙。老城和绿洲的人都来了，和你一起上。"),
      line("outer-wall-open-2", "batu", "smile", "营地来了六辆车。十一户人家，六辆车。"),
      line("outer-wall-open-3", "lan", "warm", "罗盘，他们是看见灯来的。"),
    ],
    [
      line("outer-wall-radio-1", "batu", "fierce", "跟着我的车走，我挡着！", "start"),
      line("outer-wall-radio-2", "wei", "proud", "墙开口子了！往里压！", "half"),
      line("outer-wall-radio-3", "lan", "grave", "有人倒下了。别停，停下来，倒下的会更多。", "ally-destroyed"),
    ],
    [
      line("outer-wall-close-1", "ye", "tired", "那些人都没穿军装。是你们叫来的？"),
      line("outer-wall-close-2", "lan", "calm", "没有人叫他们。"),
    ],
  ),
  "arsenal-avenue": stage(
    [
      line("arsenal-avenue-open-1", "xu", "resolve", "三条大道，后面就是兵工厂。这里的兵营都加厚过，硬打很慢。"),
      line("arsenal-avenue-open-2", "lan", "calm", "先拿据点，再打兵营。别贪快。"),
    ],
    [
      line("arsenal-avenue-radio-1", "wei", "easy", "坏了的车往据点开，我在那儿给你们修！", "start"),
      line("arsenal-avenue-radio-2", "man", "grin", "据点到手！下一个！", "outpost-won"),
      line("arsenal-avenue-radio-3", "batu", "fierce", "倒了一座。继续。", "barracks-won"),
      line("arsenal-avenue-radio-4", "lan", "grave", "我们的兵营倒了一座，那条路要漏了。", "barracks-lost"),
    ],
    [
      line("arsenal-avenue-close-1", "ye", "cold", "守城门的只剩我了。你们可以绕过去。"),
      line("arsenal-avenue-close-2", "lan", "calm", "你为什么告诉我们？"),
      line("arsenal-avenue-close-3", "ye", "tired", "因为城里的工人还没下班。别往厂房开炮。"),
    ],
  ),
  "stage-07": stage(
    [
      line("stage-07-open-1", "lan", "calm", "叶寒，工人都撤了。我们等到了最后一个人。"),
      line("stage-07-open-2", "ye", "cold", "……谢谢。那就不用留手了。"),
      line("stage-07-open-3", "wei", "worried", "她那车的导弹会拐弯！躲到柱子后头去！"),
    ],
    [
      line("stage-07-radio-1", "xu", "resolve", "先拆两座绞盘房，城门才会开。", "start"),
      line("stage-07-radio-2", "ye", "cold", "罗盘。请。", "boss"),
      line("stage-07-radio-3", "man", "grin", "导弹撞柱子上啦！", "missile-wall"),
      line("stage-07-radio-4", "ye", "tired", "打得不错。再来。", "boss-half"),
    ],
    [
      line("stage-07-close-1", "ye", "tired", "我输了。车归你们，别为难我的人。"),
      line("stage-07-close-2", "lan", "warm", "第四座灯塔，点亮了。"),
      line("stage-07-close-3", "ye", "cold", "铁冠去了最后一座灯塔。这次，他不只是要灭灯。"),
      line("stage-07-close-4", "ye", "tired", "他要把那座塔，炸成白桦城的样子。"),
    ],
  ),
  "stage-09": stage(
    [
      line("stage-09-open-1", "lan", "calm", "灯芯要送到海堤尽头的小灯塔。援军的船，靠它进港。"),
      line("stage-09-open-2", "wei", "easy", "沙洲只有退潮才过得去，看着点水。"),
      line("stage-09-open-3", "man", "worried", "要是涨潮了呢？"),
      line("stage-09-open-4", "wei", "easy", "游呗。"),
    ],
    [
      line("stage-09-radio-1", "lan", "calm", "跟着潮水走，不用赶。", "start"),
      line("stage-09-radio-2", "lan", "grave", "炮艇来了。只有岸炮打得动它，去把炮转过来。", "phase-2"),
      line("stage-09-radio-3", "wei", "proud", "打中啦！再给它一下！", "gunboat"),
    ],
    [
      line("stage-09-close-1", "lan", "warm", "船队看见灯了。他们进港了。"),
      line("stage-09-close-2", "ye", "tired", "我的人问我，能不能也去搬箱子。"),
      line("stage-09-close-3", "man", "grin", "让他们搬！重的都给他们！"),
    ],
  ),
  beachhead: stage(
    [
      line("beachhead-open-1", "lan", "calm", "船一靠岸，人就下来。给他们腾出地方。"),
      line("beachhead-open-2", "batu", "smile", "船上有我认识的人。我以为他们都不在了。"),
    ],
    [
      line("beachhead-radio-1", "man", "fierce", "第一船到了！压上去！", "start"),
      line("beachhead-radio-2", "ye", "cold", "那座兵营是我督造的。墙没有看上去那么厚。", "outpost-won"),
      line("beachhead-radio-3", "wei", "proud", "塌了！叶寒，你这活儿也不怎么样嘛！", "barracks-won"),
      line("beachhead-radio-4", "lan", "grave", "滩头的兵营丢了一座。别让他们把船赶回海里。", "barracks-lost"),
    ],
    [
      line("beachhead-close-1", "gu", "gentle", "沈岚，收手吧。天一亮，那座塔就没了，再也不会有人被光骗来。"),
      line("beachhead-close-2", "lan", "grave", "老师，天亮之前，我们会到。"),
    ],
  ),
  rearguard: stage(
    [
      line("rearguard-open-1", "lan", "grave", "城里的人要从大桥撤走。铁冠的主力就在后面。"),
      line("rearguard-open-2", "batu", "calm", "我留下断后。"),
      line("rearguard-open-3", "lan", "calm", "不是你。是我们。"),
    ],
    [
      line("rearguard-radio-1", "man", "worried", "车上都是老人和孩子。慢点，稳一点。", "start"),
      line("rearguard-radio-4", "yan", "calm", "走不动的人，我一趟一趟接。你守好桥头。", "half"),
      line("rearguard-radio-2", "wei", "worried", "人都过去了！给我点时间，我把炸药装上！", "phase-3"),
      line("rearguard-radio-3", "wei", "easy", "快了快了！这线是谁接的，红的绿的都不分！", "phase-3+7"),
    ],
    [
      line("rearguard-close-1", "batu", "smile", "桥没了。人都过来了，一个不少。"),
      line("rearguard-close-2", "lan", "warm", "罗盘，去歇一会儿。还剩最后一段路。"),
    ],
  ),
  "twin-beacons": stage(
    [
      line("twin-beacons-open-1", "lan", "calm", "灯塔前面有两座烽火台。两座都亮着，灯塔才守得住。"),
      line("twin-beacons-open-2", "man", "worried", "两头跑？咱们就这么几辆车！"),
      line("twin-beacons-open-4", "yan", "bright", "还有一架飞机。"),
      line("twin-beacons-open-3", "wei", "proud", "炮台放一头，你守另一头。这招我教过你的。"),
    ],
    [
      line("twin-beacons-radio-1", "lan", "calm", "哪边吃紧，我会告诉你。", "start"),
      line("twin-beacons-radio-2", "lan", "grave", "烽火台在挨打，快回来！", "beacon"),
      line("twin-beacons-radio-3", "xu", "resolve", "攻城炮的位置我标好了。打掉它们。", "phase-2"),
    ],
    [
      line("twin-beacons-close-1", "ye", "cold", "他在灯塔下面等你们。那辆车叫「王冠」。"),
      line("twin-beacons-close-2", "ye", "tired", "他自己开。他从不让别人开那辆车。"),
    ],
  ),
  "stage-10": stage(
    [
      line("stage-10-open-1", "lan", "calm", "这是最后一座了。塔后面，是撤出来的所有人。"),
      line("stage-10-open-2", "man", "fierce", "麻雀，就位！"),
      line("stage-10-open-3", "batu", "calm", "铁砧，就位。"),
      line("stage-10-open-7", "yan", "bright", "雨燕，在你头顶。"),
      line("stage-10-open-4", "wei", "proud", "扳手在。我哪次不在？"),
      line("stage-10-open-5", "xu", "resolve", "摆渡人……也在。"),
      line("stage-10-open-6", "lan", "warm", "罗盘，带路。"),
    ],
    [
      line("stage-10-radio-1", "lan", "calm", "墙会塌。塌了也别退太远。", "start"),
      line("stage-10-radio-2", "ye", "cold", "攻城炮的装填很慢。绕到后面，我告诉你什么时候上。", "phase-2"),
      line("stage-10-radio-3", "gu", "gentle", "你就是罗盘。一路上，都没听你说过一句话。", "boss"),
      line("stage-10-radio-4", "gu", "grave", "你也见过城市烧起来的样子吧？那就让开！", "boss-half"),
      line("stage-10-radio-5", "xu", "resolve", "它的护环开了！就是现在！", "weak"),
    ],
    [
      line("stage-10-close-1", "gu", "gentle", "……外面怎么这么亮。"),
      line("stage-10-close-2", "lan", "warm", "五座都亮了，老师。您看海上。"),
      line("stage-10-close-3", "gu", "grave", "那是……船？"),
      line("stage-10-close-4", "lan", "warm", "是白桦城的船。他们找了十年。没有光，回不来。"),
      line("stage-10-close-5", "gu", "gentle", "……把灯，再调亮一点吧。"),
    ],
  ),
});

export const COMMON_LINES = Object.freeze({
  "life-lost": line("common-life-lost", "wei", "worried", "人没事就行！换辆车，接着来！"),
  "last-life": line("common-last-life", "lan", "grave", "罗盘，这是最后一辆车了。小心。"),
  "beacon-low": line("common-beacon-low", "lan", "grave", "信标快撑不住了，快回来！"),
  "man-down": line("common-man-down", "man", "worried", "我没事！车趴了，给我一分钟！"),
  "man-back": line("common-man-back", "man", "grin", "我回来啦！想我没？"),
  "wei-down": line("common-wei-down", "wei", "worried", "哎哟！等我把自己修好先！"),
  "wei-back": line("common-wei-back", "wei", "proud", "修好了！还是我的手艺！"),
  "batu-down": line("common-batu-down", "batu", "calm", "车不行了。人还行。等我。"),
  "batu-back": line("common-batu-back", "batu", "fierce", "我回来了。"),
  "yan-down": line("common-yan-down", "yan", "calm", "迫降了，人没事。换一架就来。"),
  "yan-back": line("common-yan-back", "yan", "bright", "雨燕回来了。天上归我。"),
});

export function storyLines() {
  return [
    ...PROLOGUE,
    ...Object.values(CHAPTER_LINES),
    ...Object.values(STAGE_LINES).flatMap((s) => [...s.open, ...s.radio, ...s.close]),
    ...EPILOGUE,
    ...Object.values(COMMON_LINES),
  ];
}
