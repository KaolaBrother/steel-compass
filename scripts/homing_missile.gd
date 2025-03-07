extends Area3D

class_name HomingMissile

# 导弹属性
var speed: float = 12.0  # 与普通子弹相同的速度
var damage: int = 2  # 默认伤害值，通常是普通子弹的两倍
var source: Node = null  # 发射源
var lifetime: float = 8.0  # 导弹最大存活时间
var target_group: String = "player_tanks"  # 目标组
var target: Node3D = null  # 当前跟踪的目标
var is_homing: bool = false  # 是否处于跟踪状态
var initial_height_reached: bool = false  # 是否已达到初始高度
var initial_height: float = 3.0  # 初始上升高度（4倍坦克高度）
var turn_rate: float = 2.0  # 转向速率（较低以便玩家可以躲避）

# 信号
signal hit_target
signal hit_wall

func _ready():
	# 连接碰撞信号
	body_entered.connect(_on_body_entered)
	
	# 设置导弹朝向
	look_at(global_position + Vector3.UP)
	
	# 创建导弹模型
	_create_missile_model()

func _physics_process(delta: float) -> void:
	# 减少生命周期
	lifetime -= delta
	if lifetime <= 0:
		_explode()
		return
	
	# 导弹移动逻辑
	if !initial_height_reached:
		# 初始阶段：垂直上升
		global_position.y += speed * delta
		
		# 检查是否达到初始高度
		if global_position.y >= initial_height:
			initial_height_reached = true
			is_homing = true
			_find_target()
	else:
		# 跟踪阶段
		if is_homing and target:
			# 计算到目标的方向
			var target_direction = (target.global_position - global_position).normalized()
			
			# 平滑转向目标
			var current_direction = -global_transform.basis.z
			var new_direction = current_direction.lerp(target_direction, turn_rate * delta).normalized()
			
			# 应用新方向
			look_at(global_position + new_direction, Vector3.UP)
			
			# 向前移动
			global_position += -global_transform.basis.z * speed * delta
		else:
			# 如果没有目标或不在跟踪状态，继续沿当前方向飞行
			global_position += -global_transform.basis.z * speed * delta
			
			# 尝试寻找目标
			if is_homing:
				_find_target()
		
		# 检查是否碰到地面
		if global_position.y <= 0:
			_explode()
			return

# 创建导弹模型
func _create_missile_model() -> void:
	# 创建导弹主体
	var missile_body = CSGCylinder3D.new()
	missile_body.name = "MissileBody"
	missile_body.radius = 0.15
	missile_body.height = 0.8
	missile_body.rotation_degrees = Vector3(90, 0, 0)
	
	# 创建导弹头部
	var missile_head = CSGSphere3D.new()
	missile_head.name = "MissileHead"
	missile_head.radius = 0.15
	missile_head.position = Vector3(0, 0, -0.4)
	
	# 创建导弹尾翼
	var fin1 = CSGBox3D.new()
	fin1.name = "Fin1"
	fin1.size = Vector3(0.05, 0.3, 0.3)
	fin1.position = Vector3(0.2, 0, 0.3)
	
	var fin2 = CSGBox3D.new()
	fin2.name = "Fin2"
	fin2.size = Vector3(0.05, 0.3, 0.3)
	fin2.position = Vector3(-0.2, 0, 0.3)
	
	var fin3 = CSGBox3D.new()
	fin3.name = "Fin3"
	fin3.size = Vector3(0.3, 0.05, 0.3)
	fin3.position = Vector3(0, 0.2, 0.3)
	
	var fin4 = CSGBox3D.new()
	fin4.name = "Fin4"
	fin4.size = Vector3(0.3, 0.05, 0.3)
	fin4.position = Vector3(0, -0.2, 0.3)
	
	# 创建导弹尾部火焰
	var flame = CSGCylinder3D.new()
	flame.name = "Flame"
	flame.radius = 0.1
	flame.height = 0.5
	flame.position = Vector3(0, 0, 0.6)
	flame.rotation_degrees = Vector3(90, 0, 0)
	
	# 设置材质
	var missile_material = StandardMaterial3D.new()
	missile_material.albedo_color = Color(0.7, 0.0, 0.0)  # 红色
	
	var head_material = StandardMaterial3D.new()
	head_material.albedo_color = Color(0.8, 0.8, 0.8)  # 银色
	
	var flame_material = StandardMaterial3D.new()
	flame_material.albedo_color = Color(1.0, 0.5, 0.0)  # 橙色
	flame_material.emission_enabled = true
	flame_material.emission = Color(1.0, 0.3, 0.0)
	flame_material.emission_energy_multiplier = 3.0
	
	missile_body.material = missile_material
	missile_head.material = head_material
	fin1.material = missile_material
	fin2.material = missile_material
	fin3.material = missile_material
	fin4.material = missile_material
	flame.material = flame_material
	
	# 添加到场景
	add_child(missile_body)
	add_child(missile_head)
	add_child(fin1)
	add_child(fin2)
	add_child(fin3)
	add_child(fin4)
	add_child(flame)
	
	# 添加碰撞形状
	var collision_shape = CollisionShape3D.new()
	var capsule_shape = CapsuleShape3D.new()
	capsule_shape.radius = 0.2
	capsule_shape.height = 1.0
	collision_shape.shape = capsule_shape
	collision_shape.rotation_degrees = Vector3(90, 0, 0)
	add_child(collision_shape)
	
	# 添加粒子效果（尾迹）
	_add_trail_effect()

# 添加尾迹效果
func _add_trail_effect() -> void:
	var particles = CPUParticles3D.new()
	particles.name = "TrailEffect"
	particles.emitting = true
	particles.amount = 30
	particles.lifetime = 0.5
	particles.one_shot = false
	particles.explosiveness = 0.0
	particles.randomness = 0.2
	particles.lifetime_randomness = 0.2
	
	# 设置粒子属性
	particles.mesh = SphereMesh.new()
	particles.mesh.radius = 0.05
	particles.mesh.height = 0.1
	
	# 设置发射方向和速度
	particles.direction = Vector3(0, 0, 1)  # 向后发射
	particles.spread = 10.0
	particles.gravity = Vector3.ZERO
	particles.initial_velocity_min = 0.5
	particles.initial_velocity_max = 1.0
	
	# 设置粒子颜色
	particles.color = Color(1.0, 0.5, 0.0, 0.7)  # 橙色半透明
	
	# 设置粒子大小变化
	particles.scale_amount_min = 0.1
	particles.scale_amount_max = 0.2
	particles.scale_amount_curve = Curve.new()
	particles.scale_amount_curve.add_point(Vector2(0, 1.0))
	particles.scale_amount_curve.add_point(Vector2(1, 0.0))
	
	# 设置位置
	particles.position = Vector3(0, 0, 0.6)
	
	add_child(particles)

# 寻找目标
func _find_target() -> void:
	# 获取目标组中的所有节点
	var potential_targets = get_tree().get_nodes_in_group(target_group)
	
	# 如果没有潜在目标，返回
	if potential_targets.size() == 0:
		target = null
		return
	
	# 选择最近的目标
	var closest_distance = INF
	target = null
	
	for potential_target in potential_targets:
		var distance = global_position.distance_to(potential_target.global_position)
		if distance < closest_distance:
			closest_distance = distance
			target = potential_target

# 碰撞处理
func _on_body_entered(body: Node3D) -> void:
	# 忽略自己的发射源
	if body == source:
		return
	
	# 处理不同类型的碰撞
	if body is PlayerTank and (source == null or source is EnemyTank or source is BossTank):
		# 如果导弹来自敌人，对玩家造成伤害
		body.take_damage(damage)
		emit_signal("hit_target", body)
		_explode()
	elif body is EnemyTank and (source == null or source is PlayerTank):
		# 如果导弹来自玩家，对敌人造成伤害
		# 只调用take_damage方法，让敌方坦克自己处理生命值和摧毁逻辑
		body.take_damage(damage)
		emit_signal("hit_target", body)
		_explode()
	elif body is StaticBody3D:
		# 击中墙体
		emit_signal("hit_wall", body)
		
		# 检查是否是可破坏的墙体
		if body.has_meta("destructible") and body.has_meta("wall_type"):
			var wall_type = body.get_meta("wall_type")
			var is_destructible = body.get_meta("destructible")
			
			# 引入WallGenerator的枚举类型
			const WallType = preload("res://scripts/generators/wall_generator.gd").WallType
			
			# 处理不同类型的墙体
			match wall_type:
				WallType.BRICK:
					# 砖块如果可破坏则直接摧毁
					if is_destructible:
						body.queue_free()
				WallType.STEEL:
					# 钢铁墙需要两次导弹才能摧毁
					if is_destructible:
						if not body.has_meta("missile_hits"):
							body.set_meta("missile_hits", 1)
						else:
							var hits = body.get_meta("missile_hits")
							if hits >= 1:
								body.queue_free()
							else:
								body.set_meta("missile_hits", hits + 1)
				WallType.TREES:
					# 树木可以被导弹摧毁，无论是否标记为可破坏
					body.queue_free()
		
		_explode()

# 爆炸效果
func _explode() -> void:
	# 创建爆炸效果
	_create_explosion()
	
	# 移除导弹
	queue_free()

# 创建爆炸效果
func _create_explosion() -> void:
	# 创建爆炸根节点
	var explosion_root = Node3D.new()
	explosion_root.position = global_position
	explosion_root.name = "MissileExplosion"
	
	# 主爆炸球体
	var main_explosion = CSGSphere3D.new()
	main_explosion.radius = 0.5  # 比普通子弹爆炸大
	
	# 设置爆炸材质
	var explosion_material = StandardMaterial3D.new()
	explosion_material.albedo_color = Color(1.0, 0.5, 0.0)  # 橙红色
	explosion_material.emission_enabled = true
	explosion_material.emission = Color(1.0, 0.3, 0.0)
	explosion_material.emission_energy_multiplier = 4.0
	main_explosion.material = explosion_material
	
	explosion_root.add_child(main_explosion)
	
	# 添加光源
	var light = OmniLight3D.new()
	light.light_color = Color(1.0, 0.3, 0.0)
	light.light_energy = 5.0
	light.omni_range = 5.0
	explosion_root.add_child(light)
	
	# 添加粒子
	var particles = CPUParticles3D.new()
	particles.emitting = true
	particles.amount = 50
	particles.lifetime = 0.7
	particles.one_shot = true
	particles.explosiveness = 1.0
	particles.spread = 180.0
	particles.gravity = Vector3(0, -1.0, 0)
	particles.initial_velocity_min = 3.0
	particles.initial_velocity_max = 5.0
	particles.color = Color(1.0, 0.5, 0.0)
	
	explosion_root.add_child(particles)
	
	# 添加到场景
	get_parent().add_child(explosion_root)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(main_explosion, "radius", 1.0, 0.3)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 6.0, 0.2)
	tween.chain().tween_property(main_explosion, "radius", 0.1, 0.3)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 0.0, 0.3)
	tween.parallel().tween_property(light, "light_energy", 0.0, 0.4)
	
	# 创建一个定时器来清理爆炸效果
	var cleanup_timer = Timer.new()
	cleanup_timer.wait_time = 1.0
	cleanup_timer.one_shot = true
	explosion_root.add_child(cleanup_timer)
	
	# 连接定时器超时信号
	cleanup_timer.timeout.connect(func():
		explosion_root.queue_free()
	)
	
	# 启动定时器
	cleanup_timer.start() 
