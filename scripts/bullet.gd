extends Area3D

class_name Bullet

# 子弹属性
var speed: float = 15.0
var damage: int = 1
var direction: Vector3 = Vector3.FORWARD
var source: Node = null  # 发射源（玩家或敌人）
var lifetime: float = 5.0  # 子弹最大存活时间
var bullet_collision_radius: float = 0.8  # 子弹碰撞检测半径，调大以使判定更宽松

# 信号
signal hit_wall
signal hit_tank
signal hit_bullet

func _ready():
	# 连接碰撞信号
	body_entered.connect(_on_body_entered)
	area_entered.connect(_on_area_entered)  # 添加区域检测信号
	
	# 设置子弹朝向
	look_at(global_position + direction)
	
	# 调整碰撞形状以获得更宽松的判定
	var collision_shape = get_node_or_null("CollisionShape3D")
	if collision_shape and collision_shape.shape is SphereShape3D:
		collision_shape.shape.radius = bullet_collision_radius

func _physics_process(delta: float) -> void:
	# 移动子弹
	global_position += direction * speed * delta
	
	# 减少生命周期
	lifetime -= delta
	if lifetime <= 0:
		queue_free()

# 区域碰撞处理（用于子弹与子弹碰撞）
func _on_area_entered(area: Area3D) -> void:
	# 检查是否与另一个子弹相撞
	if area is Bullet:
		# 判断是否为敌对子弹（玩家子弹与敌人子弹相撞）
		var other_bullet = area as Bullet
		var is_enemy_bullet = false
		
		# 如果一个子弹来自玩家，另一个来自敌人，则它们是敌对的
		# 使用is_instance_valid检查source是否有效
		if source == null or other_bullet.source == null:
			# 如果任一子弹的source为null，认为它们是敌对的
			is_enemy_bullet = true
		elif is_instance_valid(source) and is_instance_valid(other_bullet.source):
			# 两个子弹都有有效的source
			if (source is PlayerTank and other_bullet.source is EnemyTank) or \
			   (source is EnemyTank and other_bullet.source is PlayerTank):
				is_enemy_bullet = true
		
		# 只有敌对子弹才会相撞爆炸
		if is_enemy_bullet:
			_create_bullet_collision_explosion()
			emit_signal("hit_bullet", other_bullet)
			other_bullet.queue_free()  # 销毁另一个子弹
			queue_free()  # 销毁自己

# 碰撞处理
func _on_body_entered(body: Node3D) -> void:
	# 忽略自己的发射源
	if body == source:
		return
	
	# 处理不同类型的碰撞
	if body is PlayerTank:
		_hit_player_tank(body)
	elif body is EnemyTank:
		_hit_enemy_tank(body)
	elif body is StaticBody3D:
		_hit_wall(body)

# 击中玩家坦克
func _hit_player_tank(tank: PlayerTank) -> void:
	# 如果子弹来自敌人，或者source为null（发射源已被摧毁），造成伤害
	if source == null or source is EnemyTank:
		tank.take_damage(damage)
		emit_signal("hit_tank", tank)
		_explode()

# 击中敌人坦克
func _hit_enemy_tank(tank: EnemyTank) -> void:
	# 如果子弹来自玩家，或者source为null（发射源已被摧毁），造成伤害
	if source == null or source is PlayerTank:
		tank.take_damage(damage)
		emit_signal("hit_tank", tank)
		_explode()

# 击中墙体
func _hit_wall(wall: StaticBody3D) -> void:
	# 检查墙体是否可破坏
	if wall.has_meta("destructible") and wall.get_meta("destructible"):
		# 如果墙体可破坏，减少墙体生命值
		var wall_health = wall.get_meta("health")
		wall_health -= damage
		
		if wall_health <= 0:
			# 检查是否是老鹰被摧毁
			if wall.has_meta("wall_type") and wall.get_meta("wall_type") == WallGenerator.WallType.EAGLE:
				# 播放老鹰被摧毁的动画效果
				_create_eagle_explosion(wall)
				# 触发游戏失败
				var game_manager = get_node("/root/Main")
				if game_manager:
					game_manager.call_deferred("_on_eagle_destroyed")
			
			# 墙体被摧毁
			wall.queue_free()
		else:
			# 更新墙体生命值
			wall.set_meta("health", wall_health)
			
			# 如果是砖墙，添加受损效果
			if wall.has_meta("wall_type") and wall.get_meta("wall_type") == WallGenerator.WallType.BRICK:
				_apply_brick_damage_visual(wall)
	
	emit_signal("hit_wall", wall)
	_explode()

# 应用砖墙受损视觉效果
func _apply_brick_damage_visual(wall: StaticBody3D) -> void:
	# 查找墙体模型
	var model = null
	for child in wall.get_children():
		if child.name == "Model":
			model = child
			break
	
	if model:
		# 查找砖墙组合器
		for child in model.get_children():
			if child.name == "BrickWall":
				var brick_wall = child
				
				# 添加裂缝和碎块效果
				_add_cracks_to_brick_wall(brick_wall)
				break

# 添加裂缝到砖墙
func _add_cracks_to_brick_wall(brick_wall: CSGCombiner3D) -> void:
	# 找到基础砖块
	var base = null
	for child in brick_wall.get_children():
		if child.name == "BrickBase":
			base = child
			break
	
	if base:
		# 添加随机裂缝和缺口（使用减法操作）
		var rng = RandomNumberGenerator.new()
		rng.randomize()
		
		# 添加3-5个缺口
		for i in range(rng.randi_range(3, 5)):
			var crack = CSGBox3D.new()
			var size = base.size
			crack.size = Vector3(
				rng.randf_range(0.1, 0.3),
				rng.randf_range(0.1, 0.3),
				size.z + 0.1
			)
			
			crack.position = Vector3(
				rng.randf_range(-size.x/3, size.x/3),
				rng.randf_range(-size.y/3, size.y/3),
				0
			)
			
			crack.rotation_degrees = Vector3(0, 0, rng.randf_range(-45, 45))
			crack.operation = CSGShape3D.OPERATION_SUBTRACTION
			
			brick_wall.add_child(crack)
		
		# 修改基础砖块的外观
		if base.material:
			base.material.albedo_color = base.material.albedo_color.darkened(0.3)

# 子弹相撞爆炸效果
func _create_bullet_collision_explosion() -> void:
	# 保存当前位置
	var explosion_pos = global_position
	
	# 创建一个场景根节点来包含所有效果
	var effect_root = Node3D.new()
	effect_root.name = "BulletCollisionEffect"
	get_parent().add_child(effect_root)
	effect_root.global_position = explosion_pos
	
	# 创建比普通爆炸稍大的特效
	var explosion = CSGSphere3D.new()
	explosion.radius = 0.4  # 比普通爆炸略大
	effect_root.add_child(explosion)
	
	# 设置爆炸材质 - 使用蓝白色调表示能量碰撞
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(0.7, 0.8, 1.0)  # 蓝白色
	material.emission_enabled = true
	material.emission = Color(0.5, 0.7, 1.0)  # 蓝色发光
	material.emission_energy_multiplier = 3.0
	explosion.material = material
	
	# 添加闪光效果
	var flash_light = OmniLight3D.new()
	flash_light.light_color = Color(0.7, 0.8, 1.0)  # 蓝白色光
	flash_light.light_energy = 3.0
	flash_light.omni_range = 3.0
	effect_root.add_child(flash_light)
	
	# 添加能量粒子
	var particles = CPUParticles3D.new()
	particles.name = "CollisionParticles"
	particles.emitting = true
	particles.amount = 30
	particles.lifetime = 0.5
	particles.one_shot = true
	particles.explosiveness = 1.0
	particles.randomness = 0.8
	particles.direction = Vector3.UP
	particles.spread = 180.0
	particles.gravity = Vector3.ZERO
	particles.initial_velocity_min = 3.0
	particles.initial_velocity_max = 5.0
	particles.color = Color(0.7, 0.8, 1.0)
	particles.color_ramp = Gradient.new()
	var color_ramp = particles.color_ramp
	color_ramp.add_point(0.0, Color(1.0, 1.0, 1.0, 1.0))
	color_ramp.add_point(1.0, Color(0.5, 0.7, 1.0, 0.0))
	effect_root.add_child(particles)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(explosion, "radius", 0.8, 0.15)
	tween.parallel().tween_property(explosion.material, "emission_energy_multiplier", 5.0, 0.1)
	tween.chain().tween_property(explosion, "scale", Vector3.ZERO, 0.2)
	tween.parallel().tween_property(explosion.material, "emission_energy_multiplier", 0.0, 0.2)
	tween.parallel().tween_property(flash_light, "light_energy", 0.0, 0.3)
	
	# 确保粒子在发射后正确清理
	var max_lifetime = particles.lifetime + 0.3
	
	# 创建一个定时器来清理所有效果
	var cleanup_timer = Timer.new()
	cleanup_timer.wait_time = max_lifetime
	cleanup_timer.one_shot = true
	effect_root.add_child(cleanup_timer)
	
	# 连接定时器超时信号
	cleanup_timer.timeout.connect(func():
		if is_instance_valid(effect_root):
			effect_root.queue_free()
	)
	
	# 启动定时器
	cleanup_timer.start()

# 爆炸效果
func _explode() -> void:
	# 创建爆炸效果
	_create_explosion()
	
	# 移除子弹
	queue_free()

# 创建爆炸效果
func _create_explosion() -> void:
	# 保存当前位置
	var explosion_pos = global_position
	
	# 创建爆炸根节点
	var effect_root = Node3D.new()
	effect_root.name = "BulletExplosion"
	get_parent().add_child(effect_root)
	effect_root.global_position = explosion_pos
	
	# 创建爆炸粒子效果
	var explosion = CSGSphere3D.new()
	explosion.radius = 0.3
	
	# 设置爆炸材质
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(1.0, 0.7, 0.0)  # 橙黄色
	material.emission_enabled = true
	material.emission = Color(1.0, 0.5, 0.0)
	material.emission_energy_multiplier = 2.0
	explosion.material = material
	
	effect_root.add_child(explosion)
	
	# 添加火花粒子
	var particles = CPUParticles3D.new()
	particles.name = "ExplosionParticles"
	particles.emitting = true
	particles.amount = 20
	particles.lifetime = 0.3
	particles.one_shot = true
	particles.explosiveness = 1.0
	particles.randomness = 0.7
	particles.direction = Vector3.UP
	particles.spread = 180.0
	particles.gravity = Vector3(0, -1.0, 0)
	particles.initial_velocity_min = 2.0
	particles.initial_velocity_max = 4.0
	particles.color = Color(1.0, 0.7, 0.0)
	
	effect_root.add_child(particles)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(explosion, "scale", Vector3(2, 2, 2), 0.2)
	tween.tween_property(explosion, "scale", Vector3.ZERO, 0.1)
	
	# 确保粒子在发射后正确清理
	var max_lifetime = particles.lifetime + 0.3
	
	# 创建一个定时器来清理爆炸效果
	var cleanup_timer = Timer.new()
	cleanup_timer.wait_time = max_lifetime
	cleanup_timer.one_shot = true
	effect_root.add_child(cleanup_timer)
	
	# 连接定时器超时信号
	cleanup_timer.timeout.connect(func():
		if is_instance_valid(effect_root):
			effect_root.queue_free()
	)
	
	# 启动定时器
	cleanup_timer.start()

# 创建老鹰爆炸特效
func _create_eagle_explosion(eagle: StaticBody3D) -> void:
	# 获取老鹰位置
	var eagle_pos = eagle.global_position
	
	# 创建比普通爆炸更大的特效
	var explosion_root = Node3D.new()
	explosion_root.name = "EagleExplosion"
	get_parent().add_child(explosion_root)
	explosion_root.global_position = eagle_pos
	
	# 主爆炸球体
	var main_explosion = CSGSphere3D.new()
	main_explosion.radius = 2.0
	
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
	light.light_energy = 8.0
	light.omni_range = 10.0
	explosion_root.add_child(light)
	
	# 添加粒子
	var particles = CPUParticles3D.new()
	particles.emitting = true
	particles.amount = 100
	particles.lifetime = 1.0
	particles.one_shot = true
	particles.explosiveness = 0.9
	particles.spread = 180.0
	particles.gravity = Vector3(0, -1.0, 0)
	particles.initial_velocity_min = 4.0
	particles.initial_velocity_max = 8.0
	particles.color = Color(1.0, 0.5, 0.0)
	
	explosion_root.add_child(particles)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(main_explosion, "radius", 4.0, 0.5)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 6.0, 0.2)
	tween.chain().tween_property(main_explosion, "radius", 0.1, 0.5)
	tween.parallel().tween_property(main_explosion.material, "emission_energy_multiplier", 0.0, 0.5)
	tween.parallel().tween_property(light, "light_energy", 0.0, 0.7)
	
	# 创建一个定时器来清理爆炸效果
	var cleanup_timer = Timer.new()
	cleanup_timer.wait_time = 1.5  # 给足够的时间让动画完成
	cleanup_timer.one_shot = true
	explosion_root.add_child(cleanup_timer)
	
	# 连接定时器超时信号
	cleanup_timer.timeout.connect(func():
		explosion_root.queue_free()
	)
	
	# 启动定时器
	cleanup_timer.start() 
