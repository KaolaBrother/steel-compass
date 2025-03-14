extends Node

# 游戏状态枚举
enum GameState {MENU, PLAYING, PAUSED, GAME_OVER, LEVEL_COMPLETE}

# 当前游戏状态
var current_state: int = GameState.MENU

# 游戏数据
var score: int = 0
var lives: int = 3
var current_level: int = 1
var max_level: int = 10  # 更新为10关
var enemy_count: int = 0
var max_enemies: int = 20
var active_enemies: int = 0
var max_active_enemies: int = 4
var enemy_spawn_timer: float = 0.0
var enemy_spawn_interval: float = 3.0
var boss_spawn_chance: float = 0.15  # 头目坦克生成几率
var active_bonuses = []  # 当前激活的奖励效果

# 添加导弹打击相关变量
var missile_strike_active: bool = false  # 导弹打击是否激活
var missile_strike_timer: float = 0.0  # 导弹发射计时器
var missile_strike_interval: float = 2.0  # 导弹发射间隔（2秒）
var missile_strike_count: int = 0  # 已发射导弹计数
var missile_strike_max: int = 10  # 最大导弹数量

# 场景引用
@onready var ui = $UI
@onready var game_world = $GameWorld
@onready var main_menu = %MainMenu
@onready var level_select = %LevelSelect

# 场景预加载
var game_scene = preload("res://scenes/game.tscn")
var level_complete_scene = preload("res://scenes/level_complete.tscn")
var bonus_scene = preload("res://scenes/bonus.tscn")
var missile_scene = preload("res://scenes/homing_missile.tscn")
var bomber_scene = preload("res://scenes/bomber.tscn")

# 游戏实例
var current_game_instance = null
var player_tank = null
var map = null
var enemy_spawns = []

func _ready():
	# 连接所有按钮信号
	_connect_menu_signals()
	
	# 初始化游戏
	_set_game_state(GameState.MENU)

# 设置游戏状态
func _set_game_state(new_state: int):
	# 如果从暂停或游戏结束状态切换到主菜单，需要先解除暂停
	if current_state in [GameState.PAUSED, GameState.GAME_OVER] and new_state == GameState.MENU:
		get_tree().paused = false
	
	# 保存上一个状态，用于特殊处理
	var previous_state = current_state
		
	current_state = new_state
	
	match current_state:
		GameState.MENU:
			_setup_menu()
		GameState.PLAYING:
			# 如果是从暂停状态恢复，不需要重新开始游戏
			if previous_state == GameState.PAUSED:
				# 从暂停状态恢复只需要解除暂停
				get_tree().paused = false
				# 隐藏暂停面板
				if current_game_instance:
					var pause_panel = current_game_instance.get_node("GameUI/PausePanel")
					if pause_panel:
						pause_panel.visible = false
			elif previous_state == GameState.LEVEL_COMPLETE:
				# 从关卡完成状态进入下一关，保留分数和生命
				_start_game(true)
			else:
				# 其他情况，需要重新开始游戏
				_start_game(false)
		GameState.PAUSED:
			_pause_game()
		GameState.GAME_OVER:
			_game_over()
		GameState.LEVEL_COMPLETE:
			_level_complete()

# 连接菜单按钮信号
func _connect_menu_signals() -> void:
	# 主菜单按钮
	main_menu.get_node("StartButton").pressed.connect(_on_start_button_pressed)
	main_menu.get_node("LevelSelectButton").pressed.connect(_on_level_select_button_pressed)
	main_menu.get_node("QuitButton").pressed.connect(_on_quit_button_pressed)
	
	# 关卡选择按钮
	level_select.get_node("BackButton").pressed.connect(_on_back_button_pressed)
	
	# 关卡按钮
	for i in range(1, max_level + 1):
		var level_button = level_select.get_node("ScrollContainer/LevelButtonsContainer/Level" + str(i) + "Button")
		level_button.pressed.connect(func(): _on_level_button_pressed(i))

# 设置菜单状态
func _setup_menu():
	# 显示UI，隐藏游戏世界
	ui.visible = true
	main_menu.visible = true
	level_select.visible = false
	
	# 清理游戏世界
	for child in game_world.get_children():
		child.queue_free()

# 开始游戏
func _start_game(from_level_complete: bool = false):
	# 如果不是从关卡完成状态进入，则重置游戏数据
	if not from_level_complete:
		score = 0
		lives = 30
	
	# 重置关卡特定数据
	enemy_count = 0
	active_enemies = 0
	
	# 清理游戏世界
	for child in game_world.get_children():
		child.queue_free()
	
	# 隐藏主菜单UI
	ui.visible = false
	
	# 实例化游戏场景
	current_game_instance = game_scene.instantiate()
	game_world.add_child(current_game_instance)
	
	# 连接游戏信号
	_connect_game_signals()
	
	# 加载关卡
	_load_level(current_level)

# 暂停游戏
func _pause_game():
	get_tree().paused = true
	
	# 显示暂停UI
	if current_game_instance:
		var pause_panel = current_game_instance.get_node("GameUI/PausePanel")
		if pause_panel:
			pause_panel.visible = true
			
			# 连接继续游戏按钮
			var resume_button = pause_panel.get_node("ResumeButton")
			if resume_button.is_connected("pressed", _on_resume_button_pressed):
				resume_button.disconnect("pressed", _on_resume_button_pressed)
			resume_button.pressed.connect(_on_resume_button_pressed)
			
			# 连接返回主菜单按钮
			var menu_button = pause_panel.get_node("MenuButton")
			if menu_button.is_connected("pressed", _on_menu_button_pressed):
				menu_button.disconnect("pressed", _on_menu_button_pressed)
			menu_button.pressed.connect(_on_menu_button_pressed)

# 游戏结束
func _game_over():
	# 显示游戏结束UI
	if current_game_instance:
		var game_over_panel = current_game_instance.get_node("GameUI/GameOverPanel")
		game_over_panel.visible = true
		
		# 更新消息
		var message_label = game_over_panel.get_node("MessageLabel")
		if message_label:
			message_label.text = "坦克被摧毁！"
		
		# 更新最终分数
		var final_score_label = game_over_panel.get_node("FinalScoreLabel")
		final_score_label.text = "最终分数: " + str(score)
		
		# 连接返回主菜单按钮
		var menu_button = game_over_panel.get_node("MenuButton")
		if menu_button.is_connected("pressed", _on_menu_button_pressed):
			menu_button.disconnect("pressed", _on_menu_button_pressed)
		menu_button.pressed.connect(_on_menu_button_pressed)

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
	
	# 添加玩家控制脚本
	var script = load("res://scripts/player_tank.gd")
	player_tank.set_script(script)
	
	# 设置位置（确保Y轴为0）
	position.y = 0
	player_tank.position = position
	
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
	
	# 决定是否生成头目坦克（15%几率）
	var is_boss = randf() < boss_spawn_chance
	
	# 随机选择敌人类型
	var enemy_type
	
	if is_boss:
		enemy_type = TankGenerator.TankType.BOSS
	else:
		# 从低级到高级的概率递减
		var random_value = randf()
		if random_value < 0.5:  # 50%概率生成基础坦克
			enemy_type = TankGenerator.TankType.BASIC
		elif random_value < 0.75:  # 25%概率生成快速坦克
			enemy_type = TankGenerator.TankType.FAST
		elif random_value < 0.9:  # 15%概率生成强力坦克
			enemy_type = TankGenerator.TankType.POWER
		else:  # 10%概率生成装甲坦克
			enemy_type = TankGenerator.TankType.ARMOR
	
	# 将敌人生成点随机打乱顺序
	enemy_spawns.shuffle()
	
	# 尝试找到一个没有被占据的生成点
	var valid_spawn_point = null
	var collision_radius = 2.0  # 检查碰撞的半径
	
	for spawn_point in enemy_spawns:
		# 检查此生成点周围是否有其他坦克
		if _is_spawn_point_clear(spawn_point.position, collision_radius):
			valid_spawn_point = spawn_point
			break
	
	# 如果所有生成点都被占据，延迟生成
	if valid_spawn_point == null:
		return
	
	# 生成敌人坦克
	var enemy_tank = TankGenerator.generate_tank(enemy_type)
	
	# 设置位置（确保Y轴为0）
	var position = valid_spawn_point.position
	position.y = 0
	enemy_tank.position = position
	
	# 添加敌人AI脚本
	var script
	if is_boss:
		script = load("res://scripts/boss_tank.gd")
		# 连接头目坦克特有信号
		enemy_tank.set_script(script)
		enemy_tank.boss_destroyed.connect(_on_boss_destroyed)
	else:
		script = load("res://scripts/enemy_tank.gd")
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

# 检查生成点是否没有被其他坦克占据
func _is_spawn_point_clear(spawn_position: Vector3, radius: float) -> bool:
	# 获取所有坦克（玩家和敌人）
	var all_tanks = []
	all_tanks.append_array(get_tree().get_nodes_in_group("player_tanks"))
	all_tanks.append_array(get_tree().get_nodes_in_group("enemy_tanks"))
	
	# 检查每个坦克与生成点的距离
	for tank in all_tanks:
		if tank.global_position.distance_to(spawn_position) < radius:
			return false  # 生成点附近有坦克，不可用
	
	return true  # 生成点可用

# 连接游戏信号
func _connect_game_signals():
	if current_game_instance:
		# 连接暂停按钮
		var pause_button = current_game_instance.get_node("GameUI/PauseButton")
		pause_button.pressed.connect(_on_pause_button_pressed)
		
		# 不再连接相机高度滑动条，因为该UI元素已被移除

# 更新UI
func _update_ui():
	if current_game_instance:
		# 更新分数
		var score_label = current_game_instance.get_node("GameUI/ScoreLabel")
		score_label.text = "分数: " + str(score)
		
		# 更新生命
		var lives_label = current_game_instance.get_node("GameUI/LivesLabel")
		lives_label.text = "生命: " + str(lives)
		
		# 更新剩余敌方坦克数量
		var enemies_label = current_game_instance.get_node_or_null("GameUI/EnemiesLabel")
		if not enemies_label:
			# 如果标签不存在，创建一个
			enemies_label = Label.new()
			enemies_label.name = "EnemiesLabel"
			enemies_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			enemies_label.position = Vector2(900, 50)  # 在右上角显示
			enemies_label.add_theme_font_size_override("font_size", 18)
			current_game_instance.get_node("GameUI").add_child(enemies_label)
		
		# 更新标签文本
		enemies_label.text = "剩余敌方坦克: " + str(enemy_count + active_enemies)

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
	current_level = 1  # 从第一关开始
	_set_game_state(GameState.PLAYING)

func _on_restart_button_pressed():
	_set_game_state(GameState.PLAYING)

func _on_pause_button_pressed():
	if current_state == GameState.PLAYING:
		_set_game_state(GameState.PAUSED)
	else:
		_set_game_state(GameState.PLAYING)
		get_tree().paused = false

func _on_resume_button_pressed():
	# 继续游戏
	_set_game_state(GameState.PLAYING)

func _on_continue_button_pressed():
	# 如果有下一关，加载下一关
	if current_level < max_level:
		current_level += 1
		# 先清理关卡完成UI
		for child in game_world.get_children():
			child.queue_free()
		
		_set_game_state(GameState.PLAYING)
	else:
		# 否则返回主菜单
		_set_game_state(GameState.MENU)

func _on_menu_button_pressed():
	# 解除游戏暂停
	get_tree().paused = false
	
	# 设置游戏状态为菜单
	_set_game_state(GameState.MENU)

# 玩家事件处理
func _on_player_hit():
	# 播放受伤音效
	pass

func _on_player_destroyed():
	lives -= 1
	
	# 更新UI显示
	_update_ui()
	
	if lives <= 0:
		# 游戏结束
		_set_game_state(GameState.GAME_OVER)
	else:
		# 重生玩家
		var timer = get_tree().create_timer(2.0)
		timer.timeout.connect(_respawn_player)

# 重生玩家
func _respawn_player():
	# 检查map是否有效
	if map == null or not is_instance_valid(map):
		# 如果map无效，可能是因为游戏结束后重新开始，需要重新加载关卡
		if current_game_instance:
			_load_level(current_level)
		return
	
	# 增加额外检查，确保map是一个有效的节点
	if not map.has_node("Spawns") or not map.has_node("Spawns/PlayerSpawn"):
		# map结构不完整，可能是在关卡切换过程中
		print("无法找到玩家重生点")
		return
	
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

# 头目坦克被摧毁事件处理
func _on_boss_destroyed():
	# 增加额外分数
	add_score(300)  # 头目坦克额外奖励300分（总共400分）

# 生成奖励包
func _spawn_bonus(position: Vector3):
	# 创建奖励包
	var bonus = bonus_scene.instantiate()
	
	# 直接使用传入的位置，不再寻找空白位置
	var spawn_position = position
	
	# 设置位置
	bonus.position = spawn_position
	
	# 连接信号
	bonus.bonus_collected.connect(_on_bonus_collected)
	
	# 添加到场景
	current_game_instance.get_node("Level/Props").add_child(bonus)

# 奖励包被收集事件处理
func _on_bonus_collected(bonus_type: int):
	# 应用奖励效果
	_apply_bonus_effect(bonus_type)

# 应用奖励效果
func _apply_bonus_effect(bonus_type: int):
	match bonus_type:
		Bonus.BonusType.INVINCIBILITY:
			# 玩家坦克无敌10秒
			_apply_player_invincibility(10.0)
		
		Bonus.BonusType.EAGLE_SHIELD:
			# 改为快枪手奖励，玩家开火时三连发，持续60秒
			_apply_rapid_fire(60.0)
		
		Bonus.BonusType.MISSILE_STRIKE:
			# 玩家坦克向所有敌方坦克每辆发射一枚跟踪飞弹
			_apply_missile_strike()
		
		Bonus.BonusType.FREEZE_ENEMIES:
			# 敌方坦克停止行动和开炮10秒
			_apply_freeze_enemies(10.0)
		
		Bonus.BonusType.EXTRA_LIFE:
			# 玩家坦克增加一条生命
			_apply_extra_life()
			
		Bonus.BonusType.AIR_SUPPORT:
			# 呼叫空中支援轰炸机
			_apply_air_support()

# 玩家无敌效果
func _apply_player_invincibility(duration: float):
	if player_tank:
		# 调用玩家坦克的无敌方法
		player_tank._set_invincibility(true, duration)
		
		# 添加特效
		var effect = {
			"type": "invincibility",
			"timer": duration,
			"target": player_tank
		}
		active_bonuses.append(effect)
		
		# 显示提示
		_show_bonus_message("无敌状态激活！持续10秒")

# 快枪手效果（替代原来的老鹰护盾效果）
func _apply_rapid_fire(duration: float):
	if player_tank:
		# 调用玩家坦克的快速射击方法
		player_tank._set_rapid_fire(true, duration)
		
		# 添加特效
		var effect = {
			"type": "rapid_fire",
			"timer": duration,
			"target": player_tank,
			"original_fire_interval": player_tank.fire_cooldown  # 保存原始射击间隔
		}
		active_bonuses.append(effect)
		
		# 显示提示
		_show_bonus_message("快枪手模式激活！每次射击三连发，持续60秒")
		
		# 创建倒计时UI
		_create_countdown_timer("快枪手模式", duration)

# 导弹打击效果
func _apply_missile_strike():
	# 如果已经有导弹打击在进行中，不再启动新的
	if missile_strike_active:
		return
	
	# 激活导弹打击
	missile_strike_active = true
	missile_strike_timer = 0.0
	missile_strike_count = 0
	
	# 显示提示
	_show_bonus_message("导弹打击启动！每2秒发射一枚导弹，共10枚")
	
	# 立即发射第一枚导弹
	_fire_homing_missile()

# 发射自动追踪导弹
func _fire_homing_missile():
	# 获取敌方坦克
	var enemy_tanks = get_tree().get_nodes_in_group("enemy_tanks")
	
	if enemy_tanks.size() > 0 and player_tank:
		# 选择一个随机敌方坦克作为目标
		var target_enemy = enemy_tanks[randi() % enemy_tanks.size()]
		
		# 创建导弹
		var missile = missile_scene.instantiate()
		
		# 设置导弹属性
		missile.damage = 2  # 导弹伤害
		missile.source = player_tank
		missile.target_group = "enemy_tanks"
		missile.target = target_enemy  # 直接指定目标
		
		# 将导弹添加到场景
		current_game_instance.add_child(missile)
		
		# 设置导弹位置
		missile.global_position = player_tank.global_position + Vector3(0, 1.5, 0)
		
		# 增加计数
		missile_strike_count += 1
		
		# 显示提示（每5发显示一次）
		if missile_strike_count % 5 == 0 or missile_strike_count == missile_strike_max:
			_show_bonus_message("导弹打击进度：" + str(missile_strike_count) + "/" + str(missile_strike_max))
		
		# 检查是否达到最大发射数量
		if missile_strike_count >= missile_strike_max:
			missile_strike_active = false

# 冻结敌人效果
func _apply_freeze_enemies(duration: float):
	# 获取所有敌方坦克
	var enemy_tanks = get_tree().get_nodes_in_group("enemy_tanks")
	
	for enemy in enemy_tanks:
		# 调用敌方坦克的冻结方法
		enemy.freeze(duration)
	
	# 添加特效
	var effect = {
		"type": "freeze_enemies",
		"timer": duration,
		"targets": enemy_tanks
	}
	active_bonuses.append(effect)
	
	# 显示提示
	_show_bonus_message("敌方坦克已冻结！持续10秒")

# 额外生命效果
func _apply_extra_life():
	# 增加生命
	add_life()
	
	# 显示提示
	_show_bonus_message("获得额外生命！")

# 显示奖励消息
func _show_bonus_message(message: String):
	if current_game_instance:
		# 获取消息标签
		var message_label = current_game_instance.get_node_or_null("GameUI/BonusMessageLabel")
		
		# 如果标签不存在，创建一个
		if not message_label:
			message_label = Label.new()
			message_label.name = "BonusMessageLabel"
			message_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			message_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			message_label.position = Vector2(512, 300)  # 屏幕中央
			message_label.add_theme_font_size_override("font_size", 24)
			message_label.add_theme_color_override("font_color", Color(1, 1, 0))  # 黄色
			message_label.add_theme_color_override("font_outline_color", Color(0, 0, 0))
			message_label.add_theme_constant_override("outline_size", 2)
			current_game_instance.get_node("GameUI").add_child(message_label)
		
		# 设置消息
		message_label.text = message
		
		# 创建动画
		var tween = get_tree().create_tween()
		tween.tween_property(message_label, "modulate", Color(1, 1, 1, 1), 0.5)
		tween.tween_property(message_label, "modulate", Color(1, 1, 1, 1), 2.0)
		tween.tween_property(message_label, "modulate", Color(1, 1, 1, 0), 0.5)
		
		# 创建一个定时器来清理消息标签
		var cleanup_timer = Timer.new()
		cleanup_timer.wait_time = 3.0  # 给足够的时间让动画完成
		cleanup_timer.one_shot = true
		message_label.add_child(cleanup_timer)
		
		# 连接定时器超时信号
		cleanup_timer.timeout.connect(func():
			if is_instance_valid(message_label):
				message_label.queue_free()
		)
		
		# 启动定时器
		cleanup_timer.start()

# 创建倒计时UI
func _create_countdown_timer(name: String, duration: float):
	if current_game_instance:
		# 获取倒计时标签
		var countdown_label = current_game_instance.get_node_or_null("GameUI/CountdownLabel")
		
		# 如果标签不存在，创建一个
		if not countdown_label:
			countdown_label = Label.new()
			countdown_label.name = "CountdownLabel"
			countdown_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			countdown_label.position = Vector2(900, 80)  # 在右上角显示，位于敌人计数下方
			countdown_label.add_theme_font_size_override("font_size", 18)
			countdown_label.add_theme_color_override("font_color", Color(1, 0.5, 0))  # 橙色
			current_game_instance.get_node("GameUI").add_child(countdown_label)
		
		# 设置标签的元数据，用于标识当前显示的是哪种倒计时
		countdown_label.set_meta("timer_type", name)
		countdown_label.set_meta("timer_duration", duration)
		
		# 初始化显示
		var minutes = int(duration) / 60
		var seconds = int(duration) % 60
		countdown_label.text = name + ": " + "%02d:%02d" % [minutes, seconds]
		countdown_label.visible = true

# 更新奖励效果
func _update_bonus_effects(delta: float):
	var i = 0
	while i < active_bonuses.size():
		var effect = active_bonuses[i]
		effect.timer -= delta
		
		# 更新倒计时UI
		if effect.type == "rapid_fire" and current_game_instance:
			var countdown_label = current_game_instance.get_node_or_null("GameUI/CountdownLabel")
			if countdown_label and countdown_label.has_meta("timer_type") and countdown_label.get_meta("timer_type") == "快枪手模式":
				var minutes = int(effect.timer) / 60
				var seconds = int(effect.timer) % 60
				countdown_label.text = "快枪手模式: " + "%02d:%02d" % [minutes, seconds]
		
		if effect.timer <= 0:
			# 效果结束，清理
			match effect.type:
				"rapid_fire":
					# 恢复玩家坦克原始射击间隔
					if effect.target and is_instance_valid(effect.target):
						effect.target._set_rapid_fire(false, 0)
					
					# 隐藏倒计时UI
					if current_game_instance:
						var countdown_label = current_game_instance.get_node_or_null("GameUI/CountdownLabel")
						if countdown_label:
							countdown_label.visible = false
				
				"eagle_shield":
					# 恢复墙体原始状态
					for wall in effect.walls:
						if wall and is_instance_valid(wall) and wall.has_meta("original_material"):
							# 恢复原始材质
							var original_material = wall.get_meta("original_material")
							for child in wall.get_node("Model").get_children():
								if child is CSGShape3D:
									child.material = original_material
							
							# 恢复可摧毁状态
							wall.set_meta("destructible", true)
			
			# 移除效果
			active_bonuses.remove_at(i)
		else:
			i += 1

# 处理游戏逻辑更新
func _process(delta: float) -> void:
	if current_state == GameState.PLAYING:
		# 游戏运行时的逻辑
		
		# 敌人生成逻辑
		enemy_spawn_timer -= delta
		if enemy_spawn_timer <= 0 and enemy_count > 0 and active_enemies < max_active_enemies:
			_spawn_enemy_tank()
			enemy_spawn_timer = enemy_spawn_interval
		
		# 更新奖励效果
		_update_bonus_effects(delta)
		
		# 处理导弹打击计时器
		if missile_strike_active:
			missile_strike_timer += delta
			if missile_strike_timer >= missile_strike_interval:
				missile_strike_timer = 0.0
				_fire_homing_missile()
		
		# 检测M键按下（导弹打击）
		if Input.is_action_just_pressed("missile_strike"):
			_apply_missile_strike()
			
		# 检测N键按下（空中支援）
		if Input.is_action_just_pressed("air_support"):
			_apply_air_support()

func _on_level_select_button_pressed():
	main_menu.visible = false
	level_select.visible = true

func _on_back_button_pressed():
	level_select.visible = false
	main_menu.visible = true

func _on_level_button_pressed(level: int):
	current_level = level
	_set_game_state(GameState.PLAYING)

func _on_quit_button_pressed():
	get_tree().quit()

# 老鹰被摧毁事件处理
func _on_eagle_destroyed():
	# 显示游戏结束
	_set_game_state(GameState.GAME_OVER)
	
	# 更新游戏结束UI显示不同的消息
	if current_game_instance:
		var game_over_panel = current_game_instance.get_node("GameUI/GameOverPanel")
		game_over_panel.visible = true
		
		# 更新消息
		var message_label = game_over_panel.get_node("MessageLabel")
		if message_label:
			message_label.text = "老鹰被摧毁，游戏结束！"
		
		# 更新最终分数
		var final_score_label = game_over_panel.get_node("FinalScoreLabel")
		final_score_label.text = "最终分数: " + str(score)

# 空中支援效果
func _apply_air_support():
	# 显示提示
	_show_bonus_message("空中支援已呼叫！轰炸机即将到达！")
	
	# 生成轰炸机
	_spawn_bomber()

# 生成轰炸机
func _spawn_bomber():
	# 获取地图边界
	var map_bounds = _get_map_bounds()
	
	# 计算轰炸机生成位置和方向
	var entry_points = []
	var directions = []
	
	# 四个方向的入口点，减小距离为5个单位
	entry_points.append(Vector3(map_bounds.min_x - 5.0, 8.0, map_bounds.min_z + (map_bounds.max_z - map_bounds.min_z) * randf()))  # 从左侧进入
	directions.append(Vector3.RIGHT)
	
	entry_points.append(Vector3(map_bounds.max_x + 5.0, 8.0, map_bounds.min_z + (map_bounds.max_z - map_bounds.min_z) * randf()))  # 从右侧进入
	directions.append(Vector3.LEFT)
	
	entry_points.append(Vector3(map_bounds.min_x + (map_bounds.max_x - map_bounds.min_x) * randf(), 8.0, map_bounds.min_z - 5.0))  # 从上方进入
	directions.append(Vector3.BACK)
	
	entry_points.append(Vector3(map_bounds.min_x + (map_bounds.max_x - map_bounds.min_x) * randf(), 8.0, map_bounds.max_z + 5.0))  # 从下方进入
	directions.append(Vector3.FORWARD)
	
	# 随机选择入口点和方向
	var random_index = randi() % entry_points.size()
	var spawn_position = entry_points[random_index]
	var flight_direction = directions[random_index]
	
	# 创建轰炸机
	var bomber = bomber_scene.instantiate()
	current_game_instance.add_child(bomber)
	bomber.initialize(map_bounds, spawn_position, flight_direction)

# 获取地图边界
func _get_map_bounds() -> Dictionary:
	var bounds = {
		"min_x": -20.0,  # 默认值
		"max_x": 20.0,   # 默认值
		"min_z": -20.0,  # 默认值
		"max_z": 20.0    # 默认值
	}
	
	if map and is_instance_valid(map):
		# 尝试从地图节点获取实际边界
		var walls = get_tree().get_nodes_in_group("walls")
		if walls.size() > 0:
			# 初始化边界值
			bounds.min_x = INF
			bounds.max_x = -INF
			bounds.min_z = INF
			bounds.max_z = -INF
			
			# 遍历所有墙体找出边界
			for wall in walls:
				bounds.min_x = min(bounds.min_x, wall.global_position.x)
				bounds.max_x = max(bounds.max_x, wall.global_position.x)
				bounds.min_z = min(bounds.min_z, wall.global_position.z)
				bounds.max_z = max(bounds.max_z, wall.global_position.z)
			
			# 确保边界有合理的值
			if bounds.min_x == INF or bounds.max_x == -INF or bounds.min_z == INF or bounds.max_z == -INF:
				bounds.min_x = -20.0
				bounds.max_x = 20.0
				bounds.min_z = -20.0
				bounds.max_z = 20.0
	
	return bounds
