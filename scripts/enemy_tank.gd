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
var max_health: int = 1  # 记录最大生命值用于计算损伤程度

# 节点引用
@onready var turret = $Model/Turret
@onready var shoot_point = $Model/Turret/Barrel/ShootPoint

# 预加载资源
var bullet_scene = preload("res://scenes/bullet.tscn")

# 信号
signal enemy_destroyed
signal enemy_shoot

# 增加一个标志，防止重复调用destroy
var is_destroyed: bool = false

func _ready():
	# 初始化坦克属性
	_load_tank_properties()
	
	# 随机初始方向
	_choose_random_direction()
	
	# 记录初始最大生命值
	max_health = health
	
	# 锁定Y轴运动
	set_axis_lock(PhysicsServer3D.BODY_AXIS_LINEAR_Y, true)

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
	# 锁定Y轴位置
	position.y = 0
	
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
	
	# 如果还活着，显示受损效果
	if health > 0:
		_apply_damage_visual()
	
	# 检查是否摧毁
	if health <= 0:
		destroy()

# 应用受损视觉效果
func _apply_damage_visual() -> void:
	# 计算损伤程度
	var damage_ratio = 1.0 - float(health) / float(max_health)
	
	# 获取所有材质
	var materials = _get_all_materials($Model)
	
	for material in materials:
		if material is StandardMaterial3D:
			# 根据损伤程度调整颜色
			material.albedo_color = material.albedo_color.darkened(damage_ratio * 0.5)
			
			# 添加颜色变化（越受损越偏红）
			material.albedo_color = material.albedo_color.blend(Color(0.8, 0.2, 0.2, 1.0).darkened(0.5 - damage_ratio * 0.5))
	
	# 添加烟雾效果（仅当损伤超过50%）
	if damage_ratio > 0.5 and not has_node("SmokeEffect"):
		_add_smoke_effect()

# 添加烟雾效果
func _add_smoke_effect() -> void:
	# 创建粒子系统
	var particles = CPUParticles3D.new()
	particles.name = "SmokeEffect"
	particles.emitting = true
	particles.amount = 16
	particles.lifetime = 2.0
	particles.one_shot = false
	particles.explosiveness = 0.0
	particles.randomness = 0.5
	particles.lifetime_randomness = 0.3
	
	# 设置粒子属性
	particles.mesh = SphereMesh.new()
	particles.mesh.radius = 0.05
	particles.mesh.height = 0.1
	
	# 设置发射方向和速度
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 20.0
	particles.gravity = Vector3(0, 0.5, 0)
	particles.initial_velocity_min = 0.5
	particles.initial_velocity_max = 1.0
	
	# 设置粒子颜色
	particles.color = Color(0.5, 0.5, 0.5, 0.3)  # 灰色半透明
	
	# 设置粒子大小变化
	particles.scale_amount_min = 3.0
	particles.scale_amount_max = 6.0
	particles.scale_amount_curve = Curve.new()
	particles.scale_amount_curve.add_point(Vector2(0, 0.1))
	particles.scale_amount_curve.add_point(Vector2(0.5, 0.5))
	particles.scale_amount_curve.add_point(Vector2(1, 0))
	
	# 在坦克顶部添加粒子
	particles.position = Vector3(0, 1.2, 0)
	add_child(particles)

# 摧毁坦克
func destroy() -> void:
	# 如果已经被摧毁，则直接返回
	if is_destroyed:
		return
	
	# 标记为已经摧毁
	is_destroyed = true
	
	# 发射信号
	emit_signal("enemy_destroyed")
	
	# 播放爆炸效果并立即隐藏坦克模型
	$Model.visible = false
	_play_explosion()
	
	# 立即移除（不再延迟）
	queue_free()

# 播放爆炸效果
func _play_explosion() -> void:
	# 获取爆炸位置（在销毁坦克前）
	var explosion_pos = global_position
	
	# 创建爆炸效果组
	var explosion_root = Node3D.new()
	explosion_root.name = "Explosion"
	
	# 主爆炸球体
	var main_explosion = CSGSphere3D.new()
	main_explosion.radius = 1.0
	
	# 设置爆炸材质
	var explosion_material = StandardMaterial3D.new()
	explosion_material.albedo_color = Color(1.0, 0.7, 0.0)  # 橙黄色
	explosion_material.emission_enabled = true
	explosion_material.emission = Color(1.0, 0.5, 0.0)
	explosion_material.emission_energy_multiplier = 3.0
	main_explosion.material = explosion_material
	
	explosion_root.add_child(main_explosion)
	
	# 添加光源
	var light = OmniLight3D.new()
	light.light_color = Color(1.0, 0.5, 0.0)
	light.light_energy = 5.0
	light.omni_range = 5.0
	explosion_root.add_child(light)
	
	# 添加到场景 - 先添加到场景才设置全局位置
	var parent = get_parent()
	parent.add_child(explosion_root)
	explosion_root.global_position = explosion_pos
	
	# 添加火花粒子 - 确保在设置全局位置后添加粒子
	var particles = CPUParticles3D.new()
	particles.name = "SparkParticles"
	particles.emitting = true
	particles.amount = 80
	particles.lifetime = 0.7
	particles.one_shot = true
	particles.explosiveness = 0.9
	particles.randomness = 0.8
	
	# 设置粒子属性
	particles.mesh = SphereMesh.new()
	particles.mesh.radius = 0.05
	particles.mesh.height = 0.1
	
	# 设置发射方向和速度
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 180.0
	particles.gravity = Vector3(0, -1.0, 0)
	particles.initial_velocity_min = 3.0
	particles.initial_velocity_max = 5.0
	
	# 设置粒子颜色
	particles.color = Color(1.0, 0.7, 0.0)
	
	# 设置粒子大小变化
	particles.scale_amount_min = 1.0
	particles.scale_amount_max = 2.0
	particles.scale_amount_curve = Curve.new()
	particles.scale_amount_curve.add_point(Vector2(0, 1.0))
	particles.scale_amount_curve.add_point(Vector2(1, 0.0))
	
	explosion_root.add_child(particles)
	
	# 添加烟雾粒子
	var smoke_particles = CPUParticles3D.new()
	smoke_particles.name = "SmokeParticles"
	smoke_particles.emitting = true
	smoke_particles.amount = 30
	smoke_particles.lifetime = 1.5
	smoke_particles.one_shot = true
	smoke_particles.explosiveness = 0.7
	smoke_particles.randomness = 0.4
	
	# 设置烟雾粒子属性
	smoke_particles.mesh = SphereMesh.new()
	smoke_particles.mesh.radius = 0.2
	smoke_particles.mesh.height = 0.4
	
	# 设置发射方向和速度
	smoke_particles.direction = Vector3(0, 1, 0)
	smoke_particles.spread = 90.0
	smoke_particles.gravity = Vector3(0, 0.2, 0)
	smoke_particles.initial_velocity_min = 1.0
	smoke_particles.initial_velocity_max = 2.0
	
	# 设置烟雾颜色
	smoke_particles.color = Color(0.3, 0.3, 0.3, 0.6)
	
	# 设置烟雾大小变化
	smoke_particles.scale_amount_min = 0.5
	smoke_particles.scale_amount_max = 1.0
	smoke_particles.scale_amount_curve = Curve.new()
	smoke_particles.scale_amount_curve.add_point(Vector2(0, 0.2))
	smoke_particles.scale_amount_curve.add_point(Vector2(0.3, 1.0))
	smoke_particles.scale_amount_curve.add_point(Vector2(1, 1.5))
	
	explosion_root.add_child(smoke_particles)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(main_explosion, "radius", 1.5, 0.2)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 6.0, 0.1)
	tween.chain().tween_property(main_explosion, "radius", 0.1, 0.3)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 0.0, 0.3)
	tween.parallel().tween_property(light, "light_energy", 0.0, 0.4)
	
	# 设置所有粒子为一次性发射
	particles.one_shot = true
	smoke_particles.one_shot = true
	
	# 确保粒子在发射后正确清理
	var max_particle_lifetime = max(particles.lifetime, smoke_particles.lifetime) + 0.5
	
	# 创建单个定时器来清理整个爆炸效果
	var cleanup_timer = Timer.new()
	cleanup_timer.wait_time = max_particle_lifetime
	cleanup_timer.one_shot = true
	explosion_root.add_child(cleanup_timer)
	
	# 连接定时器超时信号
	cleanup_timer.timeout.connect(func():
		if is_instance_valid(explosion_root):
			explosion_root.queue_free()
	)
	
	# 启动定时器
	cleanup_timer.start()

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
