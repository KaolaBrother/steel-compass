extends CharacterBody3D

class_name EnemyTank

# 坦克属性
var speed: float = 3.0
var health: int = 1
var damage: int = 1
var fire_rate: float = 1.0
var can_fire: bool = true
var fire_cooldown: float = 0.0

# AI属性
var think_time: float = 0.0
var think_interval: float = 1.5
var direction_change_time: float = 0.0
var direction_change_interval: float = 3.0
var current_direction: Vector3 = Vector3.FORWARD
var target: Node3D = null
var is_frozen: bool = false
var frozen_timer: float = 0.0

# 节点引用
@onready var turret = $Model/Turret
@onready var shoot_point = $Model/Turret/Barrel/ShootPoint

# 预加载资源
var bullet_scene = preload("res://scenes/bullet.tscn")

# 信号
signal enemy_destroyed
signal enemy_shoot

func _ready():
	# 初始化坦克属性
	_load_tank_properties()
	
	# 随机初始方向
	_choose_random_direction()

# 加载坦克属性
func _load_tank_properties() -> void:
	if has_meta("speed"):
		speed = get_meta("speed")
	if has_meta("health"):
		health = get_meta("health")
	if has_meta("damage"):
		damage = get_meta("damage")
	if has_meta("fire_rate"):
		fire_rate = get_meta("fire_rate")

# 处理AI和移动
func _physics_process(delta: float) -> void:
	# 如果被冻结，不执行任何操作
	if is_frozen:
		frozen_timer -= delta
		if frozen_timer <= 0:
			is_frozen = false
		return
	
	# 处理射击冷却
	if !can_fire:
		fire_cooldown -= delta
		if fire_cooldown <= 0:
			can_fire = true
	
	# AI思考
	think_time -= delta
	if think_time <= 0:
		_think()
		think_time = think_interval
	
	# 方向变化
	direction_change_time -= delta
	if direction_change_time <= 0:
		_choose_random_direction()
		direction_change_time = direction_change_interval
	
	# 根据当前方向旋转坦克
	var target_rotation = Vector3.FORWARD.signed_angle_to(current_direction, Vector3.UP)
	rotation.y = target_rotation
	
	# 设置速度
	velocity = current_direction * speed
	
	# 移动坦克
	var collision = move_and_collide(velocity * delta)
	
	# 如果碰撞，改变方向
	if collision:
		_handle_collision(collision)

# AI思考
func _think() -> void:
	# 寻找目标
	_find_target()
	
	# 如果有目标，尝试射击
	if target and can_fire:
		_try_shoot_target()

# 寻找目标
func _find_target() -> void:
	# 寻找玩家坦克
	var player_tanks = get_tree().get_nodes_in_group("player_tanks")
	if player_tanks.size() > 0:
		target = player_tanks[0]
	else:
		target = null
	
	# 如果没有找到玩家，寻找老鹰
	if target == null:
		var eagles = get_tree().get_nodes_in_group("eagles")
		if eagles.size() > 0:
			target = eagles[0]

# 尝试射击目标
func _try_shoot_target() -> void:
	if target == null:
		return
	
	# 计算到目标的方向
	var to_target = (target.global_position - global_position).normalized()
	to_target.y = 0  # 保持在水平面
	
	# 如果目标在前方，射击
	var forward = Vector3.FORWARD.rotated(Vector3.UP, rotation.y)
	var dot_product = forward.dot(to_target)
	
	if dot_product > 0.9:  # 目标大致在前方
		shoot()
	else:
		# 有一定概率转向目标
		if randf() < 0.3:
			current_direction = to_target
			direction_change_time = direction_change_interval

# 选择随机方向
func _choose_random_direction() -> void:
	var directions = [
		Vector3.FORWARD,
		Vector3.BACK,
		Vector3.LEFT,
		Vector3.RIGHT
	]
	
	current_direction = directions[randi() % directions.size()]

# 处理碰撞
func _handle_collision(_collision: KinematicCollision3D) -> void:
	# 如果碰到墙，选择新方向
	_choose_random_direction()
	
	# 有一定概率尝试射击障碍物
	if randf() < 0.3 and can_fire:
		shoot()

# 射击
func shoot() -> void:
	# 设置射击冷却
	can_fire = false
	fire_cooldown = fire_rate
	
	# 创建子弹
	var bullet = bullet_scene.instantiate()
	
	# 设置子弹位置和方向
	var direction = Vector3.FORWARD.rotated(Vector3.UP, rotation.y)
	bullet.direction = direction
	bullet.damage = damage
	bullet.source = self
	
	# 将子弹添加到场景
	get_parent().add_child(bullet)
	
	# 设置位置 - 在添加到场景树后设置
	var shoot_point = $Model/Turret/Barrel/ShootPoint
	if shoot_point:
		bullet.position = shoot_point.global_position - get_parent().global_position
	
	# 发射信号
	emit_signal("enemy_shoot")

# 受到伤害
func take_damage(amount: int) -> void:
	health -= amount
	
	# 检查是否摧毁
	if health <= 0:
		destroy()

# 摧毁坦克
func destroy() -> void:
	# 发射信号
	emit_signal("enemy_destroyed")
	
	# 播放爆炸效果
	_play_explosion()
	
	# 延迟移除
	await get_tree().create_timer(0.5).timeout
	queue_free()

# 播放爆炸效果
func _play_explosion() -> void:
	# 这里将添加爆炸效果
	pass

# 冻结坦克
func freeze(duration: float) -> void:
	is_frozen = true
	frozen_timer = duration
	
	# 添加冻结视觉效果
	_toggle_freeze_effect(true)

# 切换冻结视觉效果
func _toggle_freeze_effect(enable: bool) -> void:
	# 这里将添加冻结状态的视觉效果
	if enable:
		# 添加蓝色色调
		var materials = _get_all_materials($Model)
		for material in materials:
			if material is StandardMaterial3D:
				material.albedo_color = material.albedo_color.blend(Color(0.5, 0.5, 1.0))
	else:
		# 恢复原始颜色
		# 这需要在冻结结束时调用
		pass

# 获取所有材质
func _get_all_materials(node: Node) -> Array:
	var materials = []
	
	if node is CSGShape3D and node.material:
		materials.append(node.material)
	
	for child in node.get_children():
		materials.append_array(_get_all_materials(child))
	
	return materials 
