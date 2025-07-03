const routes = [`
  host = "http://admin:@Brasil21@10.0.0.15"
	getSystemInfo = host +  "/cgi-bin/magicBox.cgi?action=getSystemInfo"
	GetBasicConfig = host + "/cgi-bin/configManager.cgi?action=getConfig"
	snapshot = host + "/cgi-bin/snapshot.cgi?channel=1"
	videoRange = host + "/cgi-bin/mediaFileFind.cgi?action=findFile&condition.Channel=1"
	getCaps = host + "/cgi-bin/devVideoDetect.cgi?action=getCaps&channel=1"
	nas = host + "/cgi-bin/configManager.cgi?action=getConfig&name=NAS"
	SupportDiskRecordType = host + "/cgi-bin/configManager.cgi?action=getConfig&name=Locales"

	GetStorageDeviceCollect = host +  "/cgi-bin/storageDevice.cgi?action=factory.getCollect"
	// 10.2.2 getDeviceAllInfo
	getDeviceAllInfo = "/cgi-bin/storageDevice.cgi?action=getDeviceAllInfo"
	// 10.4.1 GetWorkDirectoryCollect
	GetWorkDirectoryCollect = "/cgi-bin/workDirectory.cgi?action=factory.getCollect"

	// 9.System
	// 9.1.1
	GetGeneralConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=General"
	// 9.1.2 SetGeneralConfig /cgi-bin/configManager.cgi?action=setConfig&
	GetLanguageCaps = "/cgi-bin/magicBox.cgi?action=getLanguageCaps"

	GetUserGlobalConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=UserGlobal"
	GetDeviceType = "/cgi-bin/magicBox.cgi?action=getDeviceType"
	reboot = "/cgi-bin/magicBox.cgi?action=reboot"
	shutdown = "/cgi-bin/magicBox.cgi?action=shutdown"

	GetVideo = "/cgi-bin/mjpg/video.cgi?channel=1&subtype=0"
	GetStream = "/cgi-bin/realmonitor.cgi?action=getStream&channel=1&subtype=0"
	GetVideoColorConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=VideoColor"
	GetVideoInputCaps = "/cgi-bin/devVideoInput.cgi?action=getCaps&channel=0"
	// 4.4.3 GetVideoEncodeConfig
	GetVideoEncodeConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=Encode"

	SetVideoEncodeConfig = "/cgi-bin/configManager.cgi?action=setConfig&head.Video.FPS=16"

	//
	GetEventHandler = "/cgi-bin/configManager.cgi?action=getConfig&name=MotionDetect"
	SetEventHandler = "/cgi-bin/configManager.cgi?action=setConfig&MotionDetect[0].EventHandler.AlarmOutChannels[0]=8"
	// 6.2.1
	GetAlarmConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=Alarm"

	// 6.2.5 GetInSlots
	GetInSlots  = "/cgi-bin/alarm.cgi?action=getInSlots"
	GetOutSlots = "/cgi-bin/alarm.cgi?action=getOutSlots"
	//6.2.7 GetInState
	GetInState = "/cgi-bin/alarm.cgi?action=getInState"
	//6.2.8 GetOutState
	GetOutState = "/cgi-bin/alarm.cgi?action=getOutState"

	GetChannelInState  = "/cgi-bin/alarm.cgi?action=getInState&channel=0"
	GetChannelOutState = "/cgi-bin/alarm.cgi?action=getOutState&channel=1"
	//6.3.1 GetMotionDetectConfig
	GetMotionDetectConfig = "/cgi-bin/configManager.cgi?action=getConfig&name=MotionDetect"

	//6.9 GetEventIndexes [VideoMotion : VideoLoss : VideoBlind : AlarmLocal]
	GetEventIndexes = "/cgi-bin/eventManager.cgi?action=getEventIndexes&code=VideoMotion"
	`
]
