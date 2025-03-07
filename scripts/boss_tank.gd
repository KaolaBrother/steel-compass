extends EnemyTank

class_name BossTank

# 头目坦克特有属性
var color_change_time: float = 0.0
var color_change_interval: float = 0.05  # 颜色变化间隔
var hue_offset: float = 0.0  # 色相偏移
var shot_count: int = 0  # 射击计数
var missile_cooldown: float = 0.0  # 导弹冷却时间
var can_fire_missile: bool = true  # 是否可以发射导弹
var missile_fire_rate: float = 6.0  # 导弹发射频率

# 预加载资源
var missile_scene = preload("res://scenes/homing_missile.tscn")

# 信号
signal boss_destroyed

func _ready():
	# 调用父类的_ready方法
	super._ready()
	
	# 设置头目坦克特有属性
	think_interval = 1.0  # 更频繁地思考
	direction_change_interval = 4.0  # 更少地改变方向
	
	# 添加到头目坦克组
	add_to_group("boss_tanks")

func _physics_process(delta: float) -> void:
	# 调用父类的_physics_process方法
	super._physics_process(delta)
	
	# 如果被冻结，不执行颜色变化
	if is_frozen:
		return
	
	# 处理颜色变化
	color_change_time -= delta
	if color_change_time <= 0:
		_change_color()
		color_change_time = color_change_interval
	
	# 处理导弹冷却
	if !can_fire_missile:
		missile_cooldown -= delta
		if missile_cooldown <= 0:
			can_fire_missile = true

# 改变颜色
func _change_color() -> void:
	# 增加色相偏移
	hue_offset += 0.01
	if hue_offset > 1.0:
		hue_offset = 0.0
	
	# 创建一个基于色相偏移的新颜色
	var new_color = Color.from_hsv(hue_offset, 0.8, 0.8)
	
	# 获取所有材质
	var materials = _get_all_materials($Model)
	
	# 更新所有材质的颜色
	for material in materials:
		if material is StandardMaterial3D:
			# 更新基础颜色
			material.albedo_color = new_color
			
			# 更新发光颜色
			if material.emission_enabled:
				material.emission = new_color.lightened(0.5)

# 重写AI思考方法，使头目坦克更具攻击性
func _think() -> void:
	# 寻找目标
	_find_target()
	
	# 如果有目标，尝试射击
	if target and can_fire:
		# 头目坦克更倾向于射击
		_try_shoot_target()
	
	# 检查是否可以发射导弹
	if can_fire_missile and shot_count >= 2:
		_fire_missile()
		shot_count = 0  # 重置射击计数

# 重写寻找目标方法，使头目坦克更倾向于攻击玩家和老鹰
func _find_target() -> void:
	# 寻找玩家坦克
	var player_tanks = get_tree().get_nodes_in_group("player_tanks")
	if player_tanks.size() > 0:
		target = player_tanks[0]
		return  # 找到玩家后立即返回，优先攻击玩家
	
	# 如果没有找到玩家，寻找老鹰
	var eagles = get_tree().get_nodes_in_group("eagles")
	if eagles.size() > 0:
		target = eagles[0]

# 重写尝试射击目标方法，使头目坦克更容易射中目标
func _try_shoot_target() -> void:
	if target == null:
		return
	
	# 计算到目标的方向
	var to_target = (target.global_position - global_position).normalized()
	to_target.y = 0  # 保持在水平面
	
	# 如果目标在前方，射击
	var forward = Vector3.FORWARD.rotated(Vector3.UP, rotation.y)
	var dot_product = forward.dot(to_target)
	
	if dot_product > 0.8:  # 目标大致在前方（比普通敌人的0.9更宽松）
		shoot()
	else:
		# 更高概率转向目标
		if randf() < 0.5:  # 比普通敌人的0.3更高
			current_direction = to_target
			direction_change_time = direction_change_interval

# 重写射击方法，增加射击计数
func shoot() -> void:
	# 调用父类的射击方法
	super.shoot()
	
	# 增加射击计数
	shot_count += 1

# 发射跟踪导弹
func _fire_missile() -> void:
	# 设置导弹冷却
	can_fire_missile = false
	missile_cooldown = missile_fire_rate
	
	# 创建导弹
	var missile = missile_scene.instantiate()
	
	# 设置导弹属性
	missile.damage = damage * 2  # 导弹伤害是普通炮弹的两倍
	missile.source = self
	missile.target_group = "player_tanks"  # 设置目标组为玩家坦克
	
	# 将导弹添加到场景
	get_parent().add_child(missile)
	
	# 设置导弹位置 - 在添加到场景树后设置
	var launch_point = $Model/Turret/TurretBase/MissileLaunchPoint
	if launch_point:
		missile.global_position = launch_point.global_position
	else:
		missile.global_position = global_position + Vector3(0, 1.5, 0)  # 默认从坦克顶部发射
	
	# 发射信号
	emit_signal("enemy_shoot")

# 重写摧毁方法，生成奖励包
func destroy() -> void:
	# 如果已经被摧毁，则直接返回
	if is_destroyed:
		return
	
	# 标记为已经摧毁
	is_destroyed = true
	
	# 发射信号
	emit_signal("enemy_destroyed")
	emit_signal("boss_destroyed")
	
	# 播放爆炸效果并立即隐藏坦克模型
	$Model.visible = false
	_play_explosion()
	
	# 生成奖励包
	_spawn_bonus()
	
	# 立即移除
	queue_free()

# 生成奖励包
func _spawn_bonus() -> void:
	# 获取游戏管理器
	var game_manager = get_node("/root/Main")
	if game_manager:
		# 调用游戏管理器的生成奖励包方法（只生成一个奖励包）
		game_manager.call_deferred("_spawn_bonus", global_position) 
