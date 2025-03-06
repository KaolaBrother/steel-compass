extends Node

# 游戏状态枚举
enum GameState {MENU, PLAYING, PAUSED, GAME_OVER, LEVEL_COMPLETE}

# 当前游戏状态
var current_state: int = GameState.MENU

# 游戏数据
var score: int = 0
var lives: int = 3
var current_level: int = 1
var max_level: int = 1  # 目前只实现第一关
var enemy_count: int = 0
var max_enemies: int = 20
var active_enemies: int = 0
var max_active_enemies: int = 4
var enemy_spawn_timer: float = 0.0
var enemy_spawn_interval: float = 3.0

# 场景引用
@onready var ui = $UI
@onready var game_world = $GameWorld
@onready var start_button = $UI/StartButton

# 场景预加载
var game_scene = preload("res://scenes/game.tscn")
var level_complete_scene = preload("res://scenes/level_complete.tscn")

# 游戏实例
var current_game_instance = null
var player_tank = null
var map = null
var enemy_spawns = []

func _ready():
	# 连接开始按钮信号
	start_button.pressed.connect(_on_start_button_pressed)
	
	# 初始化游戏
	_set_game_state(GameState.MENU)

# 设置游戏状态
func _set_game_state(new_state: int):
	current_state = new_state
	
	match current_state:
		GameState.MENU:
			_setup_menu()
		GameState.PLAYING:
			_start_game()
		GameState.PAUSED:
			_pause_game()
		GameState.GAME_OVER:
			_game_over()
		GameState.LEVEL_COMPLETE:
			_level_complete()

# 设置菜单状态
func _setup_menu():
	# 显示UI，隐藏游戏世界
	ui.visible = true
	
	# 清理游戏世界
	for child in game_world.get_children():
		child.queue_free()

# 开始游戏
func _start_game():
	# 重置游戏数据
	score = 0
	lives = 3
	enemy_count = 0
	active_enemies = 0
	
	# 隐藏主菜单UI
	ui.visible = false
	
	# 实例化游戏场景
	current_game_instance = game_scene.instantiate()
	game_world.add_child(current_game_instance)
	
	# 连接游戏信号
	_connect_game_signals()
	
	# 加载第一关
	_load_level(current_level)

# 暂停游戏
func _pause_game():
	get_tree().paused = true
	
	# 显示暂停UI
	if current_game_instance:
		var pause_panel = current_game_instance.get_node("GameUI/PausePanel")
		if pause_panel:
			pause_panel.visible = true

# 游戏结束
func _game_over():
	# 显示游戏结束UI
	if current_game_instance:
		var game_over_panel = current_game_instance.get_node("GameUI/GameOverPanel")
		game_over_panel.visible = true
		
		# 更新最终分数
		var final_score_label = game_over_panel.get_node("FinalScoreLabel")
		final_score_label.text = "最终分数: " + str(score)
		
		# 连接重新开始按钮
		var restart_button = game_over_panel.get_node("RestartButton")
		if restart_button.is_connected("pressed", _on_restart_button_pressed):
			restart_button.disconnect("pressed", _on_restart_button_pressed)
		restart_button.pressed.connect(_on_restart_button_pressed)

# 关卡完成
func _level_complete():
	# 清理当前游戏实例
	if current_game_instance:
		current_game_instance.queue_free()
		current_game_instance = null
	
	# 实例化关卡完成场景
	var level_complete_instance = level_complete_scene.instantiate()
	game_world.add_child(level_complete_instance)
	
	# 更新统计信息
	var score_label = level_complete_instance.get_node("VBoxContainer/StatsContainer/ScoreLabel")
	score_label.text = "得分: " + str(score)
	
	var tanks_destroyed_label = level_complete_instance.get_node("VBoxContainer/StatsContainer/TanksDestroyedLabel")
	tanks_destroyed_label.text = "摧毁坦克: " + str(max_enemies - enemy_count)
	
	# 连接按钮信号
	var continue_button = level_complete_instance.get_node("VBoxContainer/ContinueButton")
	var menu_button = level_complete_instance.get_node("VBoxContainer/MenuButton")
	
	continue_button.pressed.connect(_on_continue_button_pressed)
	menu_button.pressed.connect(_on_menu_button_pressed)

# 加载关卡
func _load_level(level_number: int):
	# 重置关卡数据
	enemy_count = max_enemies
	active_enemies = 0
	enemy_spawn_timer = 0.0
	enemy_spawns = []
	
	# 获取关卡节点
	var level_node = current_game_instance.get_node("Level")
	
	# 生成地图
	map = MapGenerator.generate_map(level_number)
	level_node.add_child(map)
	
	# 获取玩家生成点
	var player_spawn = map.get_node("Spawns/PlayerSpawn")
	if player_spawn:
		# 生成玩家坦克
		_spawn_player_tank(player_spawn.global_position)
	
	# 获取敌人生成点
	for i in range(map.get_node("Spawns").get_child_count()):
		var spawn = map.get_node("Spawns").get_child(i)
		if spawn.name.begins_with("EnemySpawn"):
			enemy_spawns.append(spawn)
	
	# 更新UI
	_update_ui()

# 生成玩家坦克
func _spawn_player_tank(position: Vector3):
	# 生成玩家坦克
	player_tank = TankGenerator.generate_tank(TankGenerator.TankType.PLAYER)
	player_tank.global_position = position
	
	# 添加玩家控制脚本
	var script = load("res://scripts/player_tank.gd")
	player_tank.set_script(script)
	
	# 添加到坦克组
	player_tank.add_to_group("player_tanks")
	
	# 连接信号
	player_tank.player_hit.connect(_on_player_hit)
	player_tank.player_destroyed.connect(_on_player_destroyed)
	
	# 添加到场景
	current_game_instance.get_node("Tanks/PlayerTank").add_child(player_tank)

# 生成敌人坦克
func _spawn_enemy_tank():
	# 如果没有更多敌人或已达到最大活跃敌人数，不生成
	if enemy_count <= 0 or active_enemies >= max_active_enemies:
		return
	
	# 随机选择敌人类型
	var enemy_types = [
		TankGenerator.TankType.BASIC,
		TankGenerator.TankType.FAST,
		TankGenerator.TankType.POWER,
		TankGenerator.TankType.ARMOR
	]
	
	var enemy_type = enemy_types[randi() % enemy_types.size()]
	
	# 随机选择生成点
	var spawn_point = enemy_spawns[randi() % enemy_spawns.size()]
	
	# 生成敌人坦克
	var enemy_tank = TankGenerator.generate_tank(enemy_type)
	enemy_tank.global_position = spawn_point.global_position
	
	# 添加敌人AI脚本
	var script = load("res://scripts/enemy_tank.gd")
	enemy_tank.set_script(script)
	
	# 添加到敌人组
	enemy_tank.add_to_group("enemy_tanks")
	
	# 连接信号
	enemy_tank.enemy_destroyed.connect(_on_enemy_destroyed)
	
	# 添加到场景
	current_game_instance.get_node("Tanks/EnemyTanks").add_child(enemy_tank)
	
	# 更新计数
	enemy_count -= 1
	active_enemies += 1
	
	# 更新UI
	_update_ui()

# 连接游戏信号
func _connect_game_signals():
	if current_game_instance:
		# 连接暂停按钮
		var pause_button = current_game_instance.get_node("GameUI/PauseButton")
		pause_button.pressed.connect(_on_pause_button_pressed)
		
		# 连接相机高度滑动条
		var camera_slider = current_game_instance.get_node("GameUI/CameraControl/CameraHeightSlider")
		camera_slider.value_changed.connect(_on_camera_height_changed)

# 更新UI
func _update_ui():
	if current_game_instance:
		# 更新分数
		var score_label = current_game_instance.get_node("GameUI/ScoreLabel")
		score_label.text = "分数: " + str(score)
		
		# 更新生命
		var lives_label = current_game_instance.get_node("GameUI/LivesLabel")
		lives_label.text = "生命: " + str(lives)

# 增加分数
func add_score(points: int):
	score += points
	_update_ui()

# 增加生命
func add_life():
	lives += 1
	_update_ui()

# 按钮事件处理
func _on_start_button_pressed():
	_set_game_state(GameState.PLAYING)

func _on_restart_button_pressed():
	_set_game_state(GameState.PLAYING)

func _on_pause_button_pressed():
	if current_state == GameState.PLAYING:
		_set_game_state(GameState.PAUSED)
	else:
		_set_game_state(GameState.PLAYING)
		get_tree().paused = false

func _on_continue_button_pressed():
	# 如果有下一关，加载下一关
	if current_level < max_level:
		current_level += 1
		_set_game_state(GameState.PLAYING)
	else:
		# 否则返回主菜单
		_set_game_state(GameState.MENU)

func _on_menu_button_pressed():
	_set_game_state(GameState.MENU)

# 玩家事件处理
func _on_player_hit():
	# 播放受伤音效
	pass

func _on_player_destroyed():
	lives -= 1
	
	if lives <= 0:
		# 游戏结束
		_set_game_state(GameState.GAME_OVER)
	else:
		# 重生玩家
		var timer = get_tree().create_timer(2.0)
		timer.timeout.connect(_respawn_player)

# 重生玩家
func _respawn_player():
	var player_spawn = map.get_node("Spawns/PlayerSpawn")
	if player_spawn:
		_spawn_player_tank(player_spawn.global_position)

# 敌人事件处理
func _on_enemy_destroyed():
	# 增加分数
	add_score(100)
	
	# 减少活跃敌人计数
	active_enemies -= 1
	
	# 检查是否完成关卡
	if enemy_count <= 0 and active_enemies <= 0:
		# 关卡完成
		var timer = get_tree().create_timer(2.0)
		timer.timeout.connect(func(): _set_game_state(GameState.LEVEL_COMPLETE))

# 游戏逻辑更新
func _process(delta):
	if current_state == GameState.PLAYING:
		# 敌人生成逻辑
		enemy_spawn_timer -= delta
		if enemy_spawn_timer <= 0 and enemy_count > 0 and active_enemies < max_active_enemies:
			_spawn_enemy_tank()
			enemy_spawn_timer = enemy_spawn_interval

# 相机高度变化处理
func _on_camera_height_changed(value: float):
	if current_game_instance:
		var camera = current_game_instance.get_node("CameraRig/Camera3D")
		if camera:
			# 计算新的相机位置
			var camera_transform = camera.transform
			camera_transform.origin.z = value
			camera.transform = camera_transform