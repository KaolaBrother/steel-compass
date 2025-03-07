extends CharacterBody3D

class_name PlayerTank

# 坦克属性
var speed: float = 5.0
var health: int = 3  # 健康值为3
var max_health: int = 3  # 最大健康值
var damage: int = 1
var fire_rate: float = 0.5
var can_fire: bool = true
var fire_cooldown: float = 0.0

# 坦克状态
var is_invincible: bool = false
var invincibility_timer: float = 0.0
var invincibility_duration: float = 1.0
var current_direction: Vector3 = Vector3.FORWARD

# 特效节点
var blue_smoke_effect: CPUParticles3D = null
var black_smoke_effect: CPUParticles3D = null

# 闪烁效果tween
var blink_tween: Tween = null

# 节点引用
@onready var turret = $Model/Turret
@onready var shoot_point = $Model/Turret/Barrel/ShootPoint

# 预加载资源
var bullet_scene = preload("res://scenes/bullet.tscn")

# 信号
signal player_hit
signal player_destroyed
signal player_shoot

# 添加快速射击相关变量
var is_rapid_fire_active: bool = false  # 快速射击是否激活
var rapid_fire_timer: float = 0.0  # 快速射击计时器
var original_fire_cooldown: float  # 原始射击冷却时间
var burst_count: int = 0  # 连发计数
var max_burst: int = 3  # 最大连发数量
var burst_delay: float = 0.1  # 连发间隔

func _ready():
	# 初始化坦克属性
	_load_tank_properties()
	
	# 初始化无敌状态（生成时短暂无敌）
	_set_invincibility(true, 1.0)
	
	# 记录最大生命值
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

# 处理输入和移动
func _physics_process(delta: float) -> void:
	# 锁定Y轴位置
	position.y = 0
	
	# 处理无敌状态计时
	if is_invincible:
		invincibility_timer -= delta
		if invincibility_timer <= 0:
			_set_invincibility(false)
	
	# 处理射击冷却
	if !can_fire:
		fire_cooldown -= delta
		if fire_cooldown <= 0:
			can_fire = true
	
	# 获取输入方向
	var input_dir = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var direction = Vector3(input_dir.x, 0, input_dir.y).normalized()
	
	# 如果有输入，更新朝向和移动
	if direction != Vector3.ZERO:
		current_direction = direction
		
		# 根据移动方向旋转坦克
		var target_rotation = Vector3.FORWARD.signed_angle_to(current_direction, Vector3.UP)
		rotation.y = target_rotation
		
		# 只有在有输入时才设置速度
		velocity = current_direction * speed
	else:
		# 没有输入时停止移动
		velocity = Vector3.ZERO
	
	# 移动坦克
	move_and_slide()
	
	# 处理射击
	if Input.is_action_just_pressed("ui_select") and can_fire:
		shoot()

# 射击
func shoot() -> void:
	# 设置射击冷却
	can_fire = false
	fire_cooldown = fire_rate
	
	# 执行射击
	_fire_single_shot()
	
	# 如果快速射击模式开启，执行连发
	if is_rapid_fire_active:
		burst_count = 1  # 第一发已经射出
		
		# 创建计时器执行连发
		var timer1 = get_tree().create_timer(burst_delay)
		timer1.timeout.connect(func(): 
			if is_instance_valid(self) and is_rapid_fire_active:
				_fire_single_shot()
				burst_count += 1
		)
		
		# 第三发
		var timer2 = get_tree().create_timer(burst_delay * 2)
		timer2.timeout.connect(func(): 
			if is_instance_valid(self) and is_rapid_fire_active:
				_fire_single_shot()
				burst_count += 1
		)

# 单发射击逻辑，从原shoot函数提取
func _fire_single_shot() -> void:
	# 创建子弹
	var bullet = bullet_scene.instantiate()
	
	# 设置子弹方向和伤害
	bullet.direction = current_direction
	bullet.damage = damage
	bullet.source = self
	
	# 将子弹添加到场景
	get_parent().add_child(bullet)
	
	# 设置位置 - 在添加到场景树后设置
	var shoot_point = $Model/Turret/Barrel/ShootPoint
	if shoot_point:
		bullet.position = shoot_point.global_position - get_parent().global_position
	
	# 发射信号
	emit_signal("player_shoot")

# 受到伤害
func take_damage(amount: int) -> void:
	# 如果处于无敌状态，不受伤害
	if is_invincible:
		return
	
	health -= amount
	
	# 发射信号
	emit_signal("player_hit")
	
	# 检查是否摧毁
	if health <= 0:
		destroy()
	else:
		# 根据当前健康值添加相应的烟雾效果
		_update_damage_effects()
		
		# 受伤后短暂无敌
		_set_invincibility(true, 1.5)

# 更新受损效果
func _update_damage_effects() -> void:
	# 根据血量决定烟雾效果
	if health == 2:  # 第一次受伤，冒青烟
		_add_blue_smoke_effect()
	elif health == 1:  # 第二次受伤，冒黑烟
		_remove_smoke_effect()  # 移除青烟
		_add_black_smoke_effect()

# 添加青烟效果
func _add_blue_smoke_effect() -> void:
	# 如果已经有青烟效果，不重复添加
	if blue_smoke_effect != null:
		return
		
	# 创建青烟粒子系统
	blue_smoke_effect = CPUParticles3D.new()
	blue_smoke_effect.name = "BlueSmokeEffect"
	blue_smoke_effect.emitting = true
	blue_smoke_effect.amount = 12
	blue_smoke_effect.lifetime = 1.5
	blue_smoke_effect.one_shot = false
	blue_smoke_effect.explosiveness = 0.0
	blue_smoke_effect.randomness = 0.4
	blue_smoke_effect.lifetime_randomness = 0.2
	
	# 设置粒子属性
	blue_smoke_effect.mesh = SphereMesh.new()
	blue_smoke_effect.mesh.radius = 0.05
	blue_smoke_effect.mesh.height = 0.1
	
	# 设置发射方向和速度
	blue_smoke_effect.direction = Vector3(0, 1, 0)
	blue_smoke_effect.spread = 15.0
	blue_smoke_effect.gravity = Vector3(0, 0.2, 0)
	blue_smoke_effect.initial_velocity_min = 0.3
	blue_smoke_effect.initial_velocity_max = 0.6
	
	# 设置粒子颜色 - 青色烟雾
	blue_smoke_effect.color = Color(0.5, 0.8, 0.8, 0.4)
	
	# 设置粒子大小变化
	blue_smoke_effect.scale_amount_min = 2
	blue_smoke_effect.scale_amount_max = 4
	blue_smoke_effect.scale_amount_curve = Curve.new()
	blue_smoke_effect.scale_amount_curve.add_point(Vector2(0, 0.1))
	blue_smoke_effect.scale_amount_curve.add_point(Vector2(0.5, 0.5))
	blue_smoke_effect.scale_amount_curve.add_point(Vector2(1, 0))
	
	# 在坦克顶部添加粒子
	blue_smoke_effect.position = Vector3(0, 1.0, -0.3)
	add_child(blue_smoke_effect)

# 添加黑烟效果
func _add_black_smoke_effect() -> void:
	# 如果已经有黑烟效果，不重复添加
	if black_smoke_effect != null:
		return
		
	# 创建黑烟粒子系统
	black_smoke_effect = CPUParticles3D.new()
	black_smoke_effect.name = "BlackSmokeEffect"
	black_smoke_effect.emitting = true
	black_smoke_effect.amount = 20
	black_smoke_effect.lifetime = 2.0
	black_smoke_effect.one_shot = false
	black_smoke_effect.explosiveness = 0.05
	black_smoke_effect.randomness = 0.5
	black_smoke_effect.lifetime_randomness = 0.3
	
	# 设置粒子属性
	black_smoke_effect.mesh = SphereMesh.new()
	black_smoke_effect.mesh.radius = 0.08
	black_smoke_effect.mesh.height = 0.16
	
	# 设置发射方向和速度
	black_smoke_effect.direction = Vector3(0, 1, 0)
	black_smoke_effect.spread = 20.0
	black_smoke_effect.gravity = Vector3(0, 0.3, 0)
	black_smoke_effect.initial_velocity_min = 0.5
	black_smoke_effect.initial_velocity_max = 0.9
	
	# 设置粒子颜色 - 黑烟
	black_smoke_effect.color = Color(0.1, 0.1, 0.1, 0.6)
	
	# 设置粒子大小变化
	black_smoke_effect.scale_amount_min = 4
	black_smoke_effect.scale_amount_max = 8
	black_smoke_effect.scale_amount_curve = Curve.new()
	black_smoke_effect.scale_amount_curve.add_point(Vector2(0, 0.2))
	black_smoke_effect.scale_amount_curve.add_point(Vector2(0.5, 0.7))
	black_smoke_effect.scale_amount_curve.add_point(Vector2(1, 0.1))
	
	# 在坦克顶部添加粒子
	black_smoke_effect.position = Vector3(0, 1.0, -0.3)
	add_child(black_smoke_effect)

# 移除所有烟雾效果
func _remove_smoke_effect() -> void:
	if blue_smoke_effect != null:
		blue_smoke_effect.queue_free()
		blue_smoke_effect = null
	
	if black_smoke_effect != null:
		black_smoke_effect.queue_free()
		black_smoke_effect = null

# 摧毁坦克
func destroy() -> void:
	# 移除烟雾效果
	_remove_smoke_effect()
	
	# 发射信号
	emit_signal("player_destroyed")
	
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
	particles.scale_amount_min = 0.1
	particles.scale_amount_max = 0.2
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

# 设置无敌状态
func _set_invincibility(value: bool, duration: float = 0.0) -> void:
	# 先清理当前状态和效果
	is_invincible = false
	if blink_tween != null and blink_tween.is_valid():
		blink_tween.kill()
		blink_tween = null
	$Model.visible = true  # 确保模型可见
	
	# 设置新状态
	if value:
		is_invincible = true
		invincibility_timer = duration
		
		# 创建新的闪烁效果
		blink_tween = create_tween()
		blink_tween.set_loops()
		blink_tween.tween_property($Model, "visible", false, 0.1)
		blink_tween.tween_property($Model, "visible", true, 0.1)

# 设置快速射击状态
func _set_rapid_fire(active: bool, duration: float = 0.0):
	if active and not is_rapid_fire_active:
		# 记录原始射击冷却时间
		original_fire_cooldown = fire_cooldown
		# 不改变冷却时间，只标记模式变更
		is_rapid_fire_active = true
		# 设置计时器
		rapid_fire_timer = duration
	elif not active and is_rapid_fire_active:
		# 恢复原始射击冷却时间
		fire_cooldown = original_fire_cooldown
		# 关闭快速射击
		is_rapid_fire_active = false
		burst_count = 0

# 升级坦克
func upgrade() -> void:
	# 增加伤害
	damage += 1
	
	# 提高射速
	fire_rate = max(0.2, fire_rate - 0.1)
	
	# 这里可以添加升级视觉效果 
