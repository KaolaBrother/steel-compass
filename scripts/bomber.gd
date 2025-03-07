extends Node3D

# 轰炸机属性
var speed: float = 15.0  # 飞行速度
var bomb_interval: float = 0.2  # 投弹间隔
var bomb_timer: float = 0.0  # 投弹计时器
var bombing_active: bool = false  # 是否正在轰炸
var flight_direction: Vector3 = Vector3.FORWARD  # 飞行方向
var map_bounds: Dictionary = {}  # 地图边界
var extension_distance: float = 7.0  # 地图边界外延伸距离，缩小为7单位

# 炸弹场景
var bomb_scene = preload("res://scenes/bomb.tscn")

# 引用
var bomb_spawn_point: Node3D = null

func _ready():
	# 生成轰炸机模型
	_generate_bomber_model()
	
	# 添加炸弹生成点
	if not has_node("BombSpawnPoint"):
		var spawn_point = Marker3D.new()
		spawn_point.name = "BombSpawnPoint"
		spawn_point.position = Vector3(0, -1, 0)  # 在轰炸机底部
		add_child(spawn_point)
		bomb_spawn_point = spawn_point
	else:
		bomb_spawn_point = $BombSpawnPoint

func _process(delta):
	# 移动轰炸机
	position += flight_direction * speed * delta
	
	# 投弹逻辑
	if bombing_active:
		bomb_timer -= delta
		if bomb_timer <= 0:
			_drop_bomb()
			bomb_timer = bomb_interval
	
	# 检查是否飞离地图
	if _is_outside_map_extended():
		queue_free()
	else:
		# 检查是否进入/离开地图区域
		var in_map = _is_in_map()
		if in_map and not bombing_active:
			# 刚进入地图，开始轰炸
			bombing_active = true
			bomb_timer = 0  # 立即投下第一颗炸弹
		elif not in_map and bombing_active:
			# 飞出地图，停止轰炸
			bombing_active = false

# 检查是否在地图内
func _is_in_map() -> bool:
	return (position.x >= map_bounds.min_x and 
			position.x <= map_bounds.max_x and 
			position.z >= map_bounds.min_z and 
			position.z <= map_bounds.max_z)

# 检查是否完全飞出扩展地图区域
func _is_outside_map_extended() -> bool:
	return (position.x < map_bounds.min_x - extension_distance or 
			position.x > map_bounds.max_x + extension_distance or
			position.z < map_bounds.min_z - extension_distance or 
			position.z > map_bounds.max_z + extension_distance)

# 投下炸弹
func _drop_bomb():
	if not bomb_spawn_point:
		return
		
	var bomb = bomb_scene.instantiate()
	get_parent().add_child(bomb)
	bomb.position = bomb_spawn_point.global_position
	bomb.start_fall()

# 生成轰炸机模型
func _generate_bomber_model():
	var model = Node3D.new()
	model.name = "Model"
	add_child(model)
	
	# 机身
	var fuselage = CSGBox3D.new()
	fuselage.size = Vector3(4, 1, 2)
	fuselage.position = Vector3(0, 0, 0)
	fuselage.name = "Fuselage"
	model.add_child(fuselage)
	
	# 机翼
	var wing = CSGBox3D.new()
	wing.size = Vector3(1, 0.2, 6)
	wing.position = Vector3(0, 0.2, 0)
	wing.name = "Wing"
	model.add_child(wing)
	
	# 尾翼
	var tail = CSGBox3D.new()
	tail.size = Vector3(0.5, 1, 1)
	tail.position = Vector3(-2, 0.3, 0)
	tail.name = "Tail"
	model.add_child(tail)
	
	# 尾翼垂直部分
	var tail_vertical = CSGBox3D.new()
	tail_vertical.size = Vector3(0.5, 1, 0.2)
	tail_vertical.position = Vector3(-2, 0.8, 0)
	tail_vertical.name = "TailVertical"
	model.add_child(tail_vertical)
	
	# 螺旋桨
	var propeller = CSGCylinder3D.new()
	propeller.radius = 0.8
	propeller.height = 0.1
	propeller.position = Vector3(2.1, 0, 0)
	propeller.rotation_degrees.z = 90
	propeller.name = "Propeller"
	model.add_child(propeller)
	
	# 设置材质
	var bomber_material = StandardMaterial3D.new()
	bomber_material.albedo_color = Color(0.2, 0.2, 0.3)  # 深灰色
	
	for child in model.get_children():
		if child is CSGShape3D:
			child.material = bomber_material

# 初始化轰炸机
func initialize(bounds: Dictionary, start_position: Vector3, direction: Vector3):
	map_bounds = bounds
	position = start_position
	flight_direction = direction.normalized()
	
	# 朝向飞行方向
	look_at(position + flight_direction, Vector3.UP) 